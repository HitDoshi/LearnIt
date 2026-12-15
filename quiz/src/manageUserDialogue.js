let dialogueData = [];
let pendingDeletions = new Set();
let activeDialogueRow = null;

const dialogueTableBody = document.querySelector("#dataTable tbody");
const backButton = document.getElementById("backButton");

window.addEventListener("load", loadDialogueList);

function dialogueListCacheKey() {
  return "dialogue-list:" + lgCache.tokenKey();
}

function isType1User() {
  try {
    const user = JSON.parse(localStorage.getItem("user") || "{}");
    return String(user?.userType ?? "") === "1";
  } catch (e) {
    return false;
  }
}

function isUserDialogueId(dialogueId) {
  return String(dialogueId || "").trim().startsWith("A0.00.");
}

function lastDialogueSegment(dialogueId) {
  const parts = String(dialogueId || "").trim().split(".");
  return parts[parts.length - 1] || "";
}

function compareDialogues(a, b) {
  const aId = String(a?.dialogue_id || "").trim();
  const bId = String(b?.dialogue_id || "").trim();
  const aIsUD = isUserDialogueId(aId) ? 1 : 0;
  const bIsUD = isUserDialogueId(bId) ? 1 : 0;
  if (aIsUD !== bIsUD) return aIsUD - bIsUD;

  const aSeg = lastDialogueSegment(aId);
  const bSeg = lastDialogueSegment(bId);
  const aNum = /^\d+$/.test(aSeg) ? parseInt(aSeg, 10) : NaN;
  const bNum = /^\d+$/.test(bSeg) ? parseInt(bSeg, 10) : NaN;

  if (!Number.isNaN(aNum) && !Number.isNaN(bNum)) {
    if (aNum !== bNum) return aNum - bNum;
  } else {
    const segCmp = aSeg.localeCompare(bSeg, undefined, {
      numeric: true,
      sensitivity: "base",
    });
    if (segCmp !== 0) return segCmp;
  }

  const cmp = aId.localeCompare(bId, undefined, {
    numeric: true,
    sensitivity: "base",
  });
  if (cmp !== 0) return cmp;
  return Number(a?.id || 0) - Number(b?.id || 0);
}

function applyUserDialogues(data) {
  const list = (data?.data || []).filter((item) => item && item.dialogue_id);
  const filtered = isType1User()
    ? list
    : list.filter((item) => isUserDialogueId(item.dialogue_id));
  dialogueData = filtered.slice().sort(compareDialogues);
  renderDialogueRows(dialogueData);
}

async function refreshDialogueList(cachedData) {
  try {
    const token = localStorage.getItem("token") || "";
    const response = await fetch(`${API_URL}/api/get_dialogue_data.php?token=${token}`);
    if (!response.ok) return;
    const data = await response.json();
    if (!data?.success || lgCache.same(data, cachedData)) return;
    lgCache.write(dialogueListCacheKey(), data);
    if (pendingDeletions.size === 0) {
      applyUserDialogues(data);
    }
  } catch (error) {
    console.error("Background refresh failed", error);
  }
}

async function loadDialogueList(forceRefresh) {
  const cachedData = forceRefresh === true ? null : lgCache.read(dialogueListCacheKey());
  if (cachedData) {
    applyUserDialogues(cachedData);
    refreshDialogueList(cachedData);
    return;
  }

  try {
    $("#modal-loading").modal("show");
    await new Promise((resolve) => setTimeout(resolve, 1000));
    const token = localStorage.getItem("token") || "";
    fetch(`${API_URL}/api/get_dialogue_data.php?token=${token}`, {
      method: "GET",
    })
      .then((response) => response.json())
      .then((data) => {
        if (data?.success) {
          lgCache.write(dialogueListCacheKey(), data);
          applyUserDialogues(data);
        } else {
          showToast(data?.message || "Unable to load dialogues");
        }
        $("#modal-loading").modal("hide");
      })
      .catch((error) => {
        showToast("Error: " + error?.message);
        $("#modal-loading").modal("hide");
      });
  } catch (error) {
    showToast("Error: " + error?.message);
    $("#modal-loading").modal("hide");
  }
}

function renderDialogueRows(data) {
  if (!dialogueTableBody) return;

  dialogueTableBody.innerHTML = "";
  pendingDeletions.clear();
  hideUpdateOption();

  data.forEach((rowData) => {
    const row = createDialogueRow(rowData);
    dialogueTableBody.appendChild(row);
  });
}

function createDialogueRow(dialogue) {
  const row = document.createElement("tr");

  const idTd = document.createElement("td");
  const idLink = document.createElement("a");
  idLink.href = "javascript:void(0);";
  idLink.textContent = dialogue?.dialogue_id || "-";
  idLink.style.textDecoration = "underline";
  idLink.style.color = "blue";
  idLink.addEventListener("click", () => handleDialogueSelect(dialogue, row));
  idTd.appendChild(idLink);

  const deleteTd = document.createElement("td");
  if (isUserDialogueId(dialogue?.dialogue_id)) {
    const deleteCheckbox = document.createElement("input");
    deleteCheckbox.type = "checkbox";
    deleteCheckbox.className = "record-checkbox";
    deleteCheckbox.style.cursor = "pointer";
    deleteCheckbox.addEventListener("change", (e) => {
      if (e.target.checked) {
        pendingDeletions.add(dialogue.dialogue_id);
      } else {
        pendingDeletions.delete(dialogue.dialogue_id);
      }
      changeUpdateOption();
    });
    deleteTd.appendChild(deleteCheckbox);
  } else {
    const dash = document.createElement("span");
    dash.textContent = "—";
    dash.style.opacity = "0.45";
    dash.title = "Pre-built dialogues cannot be deleted";
    deleteTd.appendChild(dash);
  }

  row.appendChild(idTd);
  row.appendChild(deleteTd);

  return row;
}

function handleDialogueSelect(dialogue, rowEl) {
  if (!dialogue) return;

  if (activeDialogueRow) {
    activeDialogueRow.classList.remove("active-row");
  }
  activeDialogueRow = rowEl;
  activeDialogueRow.classList.add("active-row");

  // Open the modal with the selected dialogue
  if (typeof openEditSentencesModal === 'function') {
    openEditSentencesModal(dialogue);
  } else {
    // Wait for modal to be loaded
    setTimeout(() => {
      if (typeof openEditSentencesModal === 'function') {
        openEditSentencesModal(dialogue);
      }
    }, 100);
  }
}

function changeUpdateOption() {
  if (pendingDeletions.size > 0) {
    displayUpdateOption();
  } else {
    hideUpdateOption();
  }
}

function displayUpdateOption() {
  const updateIcons = document.querySelectorAll(".update-icon");
  updateIcons.forEach(function (updateIcon) {
    updateIcon.style.display = "block";
  });
}

function hideUpdateOption() {
  const updateIcons = document.querySelectorAll(".update-icon");
  updateIcons.forEach(function (updateIcon) {
    updateIcon.style.display = "none";
  });
}

function undoData() {
  pendingDeletions.clear();
  const checkboxes = document.querySelectorAll('.record-checkbox');
  checkboxes.forEach(cb => {
    cb.checked = false;
  });
  hideUpdateOption();
}

async function updateData() {
  if (pendingDeletions.size === 0) {
    showToast("No dialogues selected for deletion.");
    return;
  }

  const token = localStorage.getItem("token");
  if (!token) {
    showToast("Please login first.");
    return;
  }

  const btn = document.getElementById("updateDataBtn");
  if (btn) btn.style.pointerEvents = "none";
  $("#modal-loading").modal("show");
  await new Promise((resolve) => setTimeout(resolve, 1000));

  fetch(`${API_URL}/api/delete_user_dialogues.php?token=${token}`, {
    method: "POST",
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      dialogue_ids: Array.from(pendingDeletions)
    })
  })
    .then((response) => response.json())
    .then((data) => {
      if (data?.success) {
        showToast(data?.message || "Deleted successfully");
        hideUpdateOption();
        loadDialogueList(true);
      } else {
        showToast(data?.message || "Delete failed");
        $("#modal-loading").modal("hide");
      }
    })
    .catch((error) => {
      showToast("Error: " + error?.message);
      $("#modal-loading").modal("hide");
    })
    .finally(() => {
      if (btn) btn.style.pointerEvents = "auto";
    });
}

backButton.onclick = function () {
  window.location.href = "levelTopicSelection.html";
};

function replaceStateWithHistory(page) {
  const topicNumber = localStorage.getItem("topic");
  const token = localStorage.getItem("token");
  if (topicNumber == 0 && !token) {
    showToast(
      "Access to this section requires a login.\nPlease login first !!"
    );
  } else {
    history.replaceState(null, "", page);
    // window.location.reload();
    window.location.href = page;
  }
}