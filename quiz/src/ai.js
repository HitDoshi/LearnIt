function replaceStateWithHistory(page) {
  history.replaceState(null, '', page);
  window.location.href = page;
}

document.getElementById('backButton').onclick = function () {
  window.location.href = 'manageUserDialogue.html';
};

const MAX_WORDS_PER_ENTRY = 4;

function validateInput(raw) {
  if (!raw || !raw.trim()) return { valid: true, units: [] };

  const units = raw
    .split(';')
    .map((u) => u.trim())
    .filter((u) => u.length > 0);

  if (units.length < 1 || units.length > 8) return { valid: false, units };

  const wordPattern = /^[^\W\d_]+$/u; // Unicode letters only

  for (const unit of units) {
    const words = unit.split(/\s+/).filter((w) => w.length > 0);
    if (words.length < 1 || words.length > MAX_WORDS_PER_ENTRY) return { valid: false, units };
    for (const word of words) {
      if (!wordPattern.test(word)) return { valid: false, units };
    }
  }

  return { valid: true, units };
}

function validateDialogue(dialogue) {
  if (!Array.isArray(dialogue) || dialogue.length < 4 || dialogue.length > 6) {
    return { valid: false, pairs: [] };
  }

  const pairs = [];

  for (const item of dialogue) {
    if (
      typeof item.speaker !== 'string' || !item.speaker.trim() ||
      typeof item.source !== 'string' || !item.source.trim() ||
      typeof item.target !== 'string' || !item.target.trim()
    ) {
      return { valid: false, pairs: [] };
    }
    pairs.push({
      speaker: item.speaker.trim(),
      source: item.source.trim(),
      target: item.target.trim(),
    });
  }

  return { valid: true, pairs };
}

function renderDialogue(pairs) {
  const outputDiv = document.getElementById('output');
  outputDiv.innerHTML = '';

  pairs.forEach((pair) => {
    const pairEl = document.createElement('div');
    pairEl.className = 'dialogue-pair';

    const sourceEl = document.createElement('div');
    sourceEl.className = 'dialogue-line source-line';
    sourceEl.textContent = `${pair.speaker}: ${pair.source}`;

    const targetEl = document.createElement('div');
    targetEl.className = 'dialogue-line target-line';
    targetEl.textContent = pair.target;

    pairEl.appendChild(sourceEl);
    pairEl.appendChild(targetEl);
    outputDiv.appendChild(pairEl);
  });
}

function _openIDB(name, version) {
  return new Promise((resolve, reject) => {
    const req = (window.indexedDB || window.mozIndexedDB || window.webkitIndexedDB || window.msIndexedDB).open(name, version);
    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror = (e) => reject(e.target.error);
    req.onupgradeneeded = () => { };
  });
}

function _getAllRecords(idb, storeName) {
  return new Promise((resolve, reject) => {
    if (!idb.objectStoreNames.contains(storeName)) return resolve([]);
    const tx = idb.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = (e) => resolve(e.target.result || []);
    req.onerror = (e) => reject(e.target.error);
  });
}

// How many pairs to pick when the input is left blank.
// The backend prompt uses every pair sent, so every word shown in the box is used.
const STUBBORN_PICK_COUNT = 4;

// ─── Words for a blank input, from IndexedDB ───────────────────────────────────
// Returns [red, yellow, fav] pair lists of the current language pair (the user DB
// holds every pair). A word is in one list only: its best one (Red > Yellow > Fav).
async function buildStubbornTiers(sourceId, targetId) {
  const byKey = new Map(); // "source|target" -> { pair, rank }

  const targets = [
    { dbName: 'test', storeName: 'data' },
    { dbName: 'user', storeName: 'userData' },
  ];

  for (const { dbName, storeName } of targets) {
    try {
      const idb = await _openIDB(dbName, 1);
      const records = await _getAllRecords(idb, storeName);
      idb.close();

      for (const rec of records) {
        if (!rec.source || !rec.target) continue;
        if (Number(rec.sourceSubjectId) !== Number(sourceId) || Number(rec.targetSubjectId) !== Number(targetId)) continue;

        const status = String(rec.status || '').toUpperCase().charAt(0);
        const rank = status === 'R' ? 0 : status === 'Y' ? 1 : rec.isFav === true ? 2 : -1;
        if (rank < 0) continue;

        const pair = { source: String(rec.source).trim(), target: String(rec.target).trim() };
        const key = `${pair.source.toLowerCase()}|${pair.target.toLowerCase()}`;
        const existing = byKey.get(key);
        if (!existing || rank < existing.rank) byKey.set(key, { pair, rank });
      }
    } catch (err) {
      console.warn(`[AI] Could not read '${dbName}' DB:`, err);
    }
  }

  const tiers = [[], [], []];
  byKey.forEach(({ pair, rank }) => tiers[rank].push(pair));
  console.log(`[AI] Words for STUBBORN_ARRAY - red: ${tiers[0].length}, yellow: ${tiers[1].length}, fav: ${tiers[2].length}`);
  return tiers;
}

function shuffled(list) {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Red first, then Yellow, then Favs; random within each group
function pickStubbornPairs(tiers, count) {
  return tiers.flatMap(shuffled).slice(0, count);
}

async function callAI(source, target, selectedTheme, units, stubbornArray, model, userProfile) {
  const url = `${API_URL}/api/generate_text.php`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      source,
      target,
      selected_theme: selectedTheme,
      units,           // semicolon-separated string, or empty string
      stubborn_array: stubbornArray, // array of {source, target} objects
      model,
      user_context: userProfile,
    }),
  });

  const data = await response.json();

  if (data?.success) {
    return { success: true, dialogue: data.data?.dialogue || [] };
  }

  return { success: false, message: data?.message || 'Something went wrong.' };
}

async function saveDialogue(dialogue, source, target) {
  const token = localStorage.getItem('token');

  if (!token) {
    return { success: false, message: 'You must be logged in to save.' };
  }

  const url = `${API_URL}/api/save_ai_dialogue.php?token=${token}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source, target, dialogue }),
  });

  const data = await response.json();
  return data;
}

document.addEventListener('DOMContentLoaded', () => {

  const user = JSON.parse(localStorage.getItem('user') || '{}');
  // if (user?.userType === '1') {
  //   document.getElementById('manageDialogue').style.display = '';
  // } else {
  //   document.getElementById('manageDialogue').style.display = 'none';
  // }

  const sourceLang = JSON.parse(localStorage.getItem('source-language') || 'null');
  const targetLang = JSON.parse(localStorage.getItem('target-language') || 'null');

  if (!sourceLang || !targetLang) {
    showToast('Source or target language not set. Please configure languages first.');
  } else {
    document.getElementById('source-lang-display').textContent = sourceLang.name || '--';
    document.getElementById('target-lang-display').textContent = targetLang.name || '--';
  }

  const unitsInput = document.getElementById('units-input');
  const askButton = document.getElementById('ask-button');
  const createNewBtn = document.getElementById('create-new-button');
  const saveBtn = document.getElementById('save-button');
  const outputSection = document.getElementById('output-section');
  const outputDiv = document.getElementById('output');

  let currentPairs = null;
  // Text we put in the box from the picked Red/Yellow/Fav words. While the box still holds
  // exactly this text, it counts as "left blank" and new words are picked each time.
  let autoPickedText = '';

  async function generateDialogue() {
    const isAutoPicked = !!autoPickedText && unitsInput.value.trim() === autoPickedText;
    const raw = isAutoPicked ? '' : unitsInput.value;
    const { valid, units } = validateInput(raw);

    if (!valid) {
      showToast(`Invalid input. Use letters only, max ${MAX_WORDS_PER_ENTRY} words per entry, separated by ;`);
      return;
    }

    if (!sourceLang || !targetLang) {
      showToast('Source or target language not set.');
      return;
    }

    if (sourceLang?.description === targetLang?.description) {
      showToast('Source and target language cannot be the same. Please select different languages.');
      return;
    }

    const source = sourceLang.description;
    const target = targetLang.description;

    const selectedTheme = (typeof getSelectedTheme === 'function')
      ? getSelectedTheme()
      : 'RELIABLY HUMOROUS';

    const unitsText = units.join('; ');

    // Blank input: pick Red -> Yellow -> Fav words and show them in the box
    let stubbornArray = [];
    if (!unitsText) {
      const tiers = await buildStubbornTiers(sourceLang.id, targetLang.id);
      stubbornArray = pickStubbornPairs(tiers, STUBBORN_PICK_COUNT);
      autoPickedText = stubbornArray.map((p) => p.source).join('; ');
      unitsInput.value = autoPickedText;
      if (stubbornArray.length === 0) {
        showToast(`No Red, Yellow or Favourite words found for ${sourceLang.name} → ${targetLang.name}, so a free dialogue is created.`);
      }
    } else {
      autoPickedText = '';
    }

    // Selected model
    const selectedModel = getSelectedModel();

    // User profile context
    const cachedUser = JSON.parse(localStorage.getItem('user') || '{}');
    const userProfile = cachedUser?.user_context || '';

    outputSection.style.display = 'block';
    outputDiv.innerHTML = '<div class="dialogue-loading">Generating dialogue…</div>';
    document.getElementById('action-buttons').style.display = 'none';
    askButton.disabled = true;
    currentPairs = null;

    try {
      const result = await callAI(
        source,
        target,
        selectedTheme,
        unitsText,
        stubbornArray,
        selectedModel,
        userProfile
      );

      if (!result.success) {
        outputDiv.innerHTML = '<div class="dialogue-error">Invalid Output</div>';
        showToast(result.message);
        askButton.disabled = false;
        return;
      }

      const { valid: dialogueValid, pairs } = validateDialogue(result.dialogue);

      if (!dialogueValid) {
        outputDiv.innerHTML = '<div class="dialogue-error">Invalid Output</div>';
        askButton.disabled = false;
        return;
      }

      currentPairs = pairs;
      renderDialogue(pairs);
      document.getElementById('action-buttons').style.display = 'flex';

    } catch (error) {
      console.error('Error:', error);
      outputDiv.innerHTML = '<div class="dialogue-error">Invalid Output</div>';
      showToast('Error: ' + error.message);
    }

    askButton.disabled = false;
  }

  askButton.addEventListener('click', generateDialogue);

  createNewBtn.addEventListener('click', generateDialogue);

  saveBtn.addEventListener('click', async () => {
    if (!currentPairs) return;

    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';

    try {
      const source = sourceLang?.description;
      const target = targetLang?.description;
      const data = await saveDialogue(currentPairs, source, target);

      if (data?.success) {
        showToast('Dialogue saved!');
        outputSection.style.display = 'none';
        unitsInput.value = '';
        autoPickedText = '';
        currentPairs = null;
      } else {
        showToast(data?.message || 'Save failed.');
      }
    } catch (error) {
      console.error('Save error:', error);
      showToast('Save error: ' + error.message);
    }

    saveBtn.disabled = false;
    saveBtn.textContent = 'Save';
  });
});
