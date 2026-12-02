var dbName = "test";
var dbVersion = 1;
var storeName = "data";
var index = "subjectTopicIndex";

var topic = parseInt(localStorage.getItem("topic"));

if (topic == 0) {
  dbName = "user";
  dbVersion = 1;
  storeName = "userData";
  index = "subjectIndex";
}

const openRequest = indexedDB.open(dbName, dbVersion);
const userOpenRequest = indexedDB.open("user", 1);
let db, userDB; // Reference to the IndexedDB database
const changeFavDataState = []; // fav data ==> {id,isFav}
const changeSkipDataState = []; // skip data ==> {id,isSkip}
const deleteData = []; // delete data ==> {id}
let showInDaysDataState = [];
let currentViewData = []; // cache for the currently rendered dataset
let currentViewType = "all";

// Every record carries `_src` ('test' = level data, 'user' = user data) because the
// search shows records from both stores and their ids can collide.
// Pending changes above store { id, _src, ... } for the same reason.
const primarySrc = topic == 0 ? "user" : "test";
let allLevelsData = null; // all levels + user data of the language pair, loaded on first search
let allLevelsPromise = null;
let topicNames = null; // topicId -> level name, for the tag shown on search results

var subject = parseInt(JSON.parse(localStorage.getItem("source-language") || "{}")?.id || 1);
var targetSubjectId = parseInt(JSON.parse(localStorage.getItem("target-language") || "{}")?.id || 1);

const urlParams = new URLSearchParams(window.location.search);
const myParam = urlParams.get("id") || "1";
var totalUserData = 0;

const value = localStorage.getItem("toggle_question"); //false means source show otherwise target

var indexedDB =
  window.indexedDB ||
  window.mozIndexedDB ||
  window.webkitIndexedDB ||
  window.msIndexedDB ||
  window.shimIndexedDB;
// var request = indexedDB.deleteDatabase("test");

// Select the default option on page load
window.addEventListener("load", function () { });

// document.addEventListener('DOMContentLoaded', function() {
//   // Get all the links within the navigation menu
//   const links = document.querySelectorAll('#myNavbar a');

//   // Define a click event listener for all links
//   links.forEach(function(link) {
//     link.addEventListener('click', function(event) {
//       event.preventDefault(); // Prevent the default link behavior (page navigation)

//       // Define a new URL for each link based on your logic
//       let newURL = '';

//       console.log(link);

//       if (link.id === 'showAllLink') {
//         newURL = 'new_url_for_show_all.html';
//       } else if (link.id === 'matchPairLink') {
//         newURL = 'new_url_for_match_pair.html';
//       }
//       // Add more conditions for other links if needed

//       // Use history.replaceState to change the URL without adding a new state
//       history.replaceState(null, '', newURL);

//       // Optionally, you can update the link text or perform other actions here
//     });
//   });
// });

function replaceStateWithHistory(page) {
  const topicNumber = localStorage.getItem("topic");
  const token = localStorage.getItem("token");
  if (topicNumber == 0 && !token) {
    showToast(
      "Access to this section requires a login.\nPlease login first !!"
    );
  } else {
    try {
      history.replaceState(null, "", page);
    } catch (e) {
      // SecurityError on file:// origin (Android WebView) — safe to ignore
    }
    window.location.href = page;
  }
}

const backButton = document.getElementById("backButton");
backButton.onclick = function () {
  // window.history.back();
  window.location.href = "test.html";
};

// Check the radio button based on the 'id' parameter
if (myParam === "1") {
  document.getElementById("showAllRadio").checked = true;
} else if (myParam === "2") {
  document.getElementById("favOnlyRadio").checked = true;
} else if (myParam === "3") {
  document.getElementById("skipOnlyRadio").checked = true;
} else if (myParam === "4") {
  document.getElementById("showCurrentRadio").checked = true;
} else if (myParam === "6") {
  document.getElementById("showRedRadio").checked = true;
}

document
  .getElementById("addData-Form")
  .addEventListener("submit", function (event) {
    event.preventDefault(); // Prevent the default form submission
    const form = document.getElementById("addData-Form");

    var source = document.getElementById("source").value;
    var target = document.getElementById("target").value;
    var targetNote = document.getElementById("targetNote").value;
    var isFav = document.getElementById("favourite").checked;
    var isSkip = document.getElementById("skip").checked;

    // Check if source and target are not empty
    if (source.trim() === "" || target.trim() === "") {
    } else {
      // Perform your custom action here with source and target
      addUserData({
        subjectId: subject,
        source: source,
        target: target,
        targetNote: targetNote,
        isFav: isFav,
        isSkip: isSkip,
        showInDays: 0,
        lastShown: 0,
        targetSubjectId: targetSubjectId,
        sourceSubjectId: subject,
        topicId: 0,
      });
      // You can submit the form or perform other actions here.
    }
    $("#exampleModalCenter").modal("hide");
    form.reset();
    var navbarCollapse = document.querySelector(".navbar-collapse");

    // if (navbarCollapse.classList.contains("show")) {
    //   navbarCollapse.classList.remove("show");
    // } else {
    //   navbarCollapse.classList.add("show");
    // }
  });

document.getElementById("cancelButton").addEventListener("click", function () {
  // Get the form element by its ID
  const form = document.getElementById("addData-Form");

  // Reset the form
  form.reset();
});

openRequest.onupgradeneeded = (event) => {
  db = event.target.result;

  // Create the object store if it doesn't exist
  if (!db.objectStoreNames.contains(storeName)) {
    const objectStore = db.createObjectStore(storeName, { keyPath: "id" });
    // Create a compound index for subjectId and topicId

    if (topic == 0) {
      objectStore.createIndex(index, ["subjectId"]);
    } else {
      objectStore.createIndex(index, ["subjectId", "topicId"]);
    }
  }
};
userOpenRequest.onupgradeneeded = (event) => {
  userDB = event.target.result;

  // Create the object store if it doesn't exist
  if (!userDB.objectStoreNames.contains("userData")) {
    const objectStore = userDB.createObjectStore("userData", { keyPath: "id" });
    // Create a compound index for subjectId and topicId
    objectStore.createIndex("subjectIndex", ["sourceSubjectId", "targetSubjectId"]);
  }
};

openRequest.onerror = (event) => {
  console.error("Database error: " + event.target.error);
};
userOpenRequest.onerror = (event) => {
  console.error("Database error: " + event.target.error);
};

openRequest.onsuccess = (event) => {
  db = event.target.result;

  const dropdownItems = document.querySelectorAll(".dropdown-item");

  if (myParam == "1") {
    dropdownItems[0].style.color = "green";
    renderView("all");
  } else if (myParam == "2") {
    dropdownItems[1].style.color = "green";
    renderView("fav");
  } else if (myParam == "3") {
    dropdownItems[2].style.color = "green";
    renderView("skip");
  } else if (myParam == "4") {
    dropdownItems[3].style.color = "green";
    renderView("current");
  } else if (myParam == "6") {
    dropdownItems[5].style.color = "green";
    renderView("red");
  }


  // var navbarToggle = document.querySelector(".navbar-toggler");
  // var navbarCollapse = document.querySelector(".navbar-collapse");

  // if (navbarCollapse.classList.contains("show")) {
  //   navbarCollapse.classList.remove("show");
  // } else {
  //   navbarCollapse.classList.add("show");
  // }
};
userOpenRequest.onsuccess = (event) => {
  userDB = event.target.result;
  countTotalUserData();
};

function countTotalUserData() {
  if (!userDB) {
    console.error("Database is not open yet.");
    return;
  }
  try {
    const transaction = userDB.transaction('userData', "readonly");
    const objectStore = transaction.objectStore('userData');

    // Use count without a range to get the total count of all records
    var request = objectStore.count();

    request.onsuccess = () => {
      const totalCount = request.result;
      totalUserData = totalCount;
      console.log("Total user data count:", totalCount);
    };

    request.onerror = (error) => {
      console.error("Error counting total user data records:", error);
    };
  } catch (error) {
    console.error("Error in countTotalUsers function:", error);
  }
}


function isSameRecord(a, b) {
  return a.id === b.id && a._src === b._src;
}

function storeNameFor(src) {
  return src === "user" ? "userData" : "data";
}

// Opens an existing database without creating it (a missing one rejects).
function openExistingDB(name) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onsuccess = (e) => resolve(e.target.result);
    req.onerror = (e) => reject(e.target.error);
    req.onupgradeneeded = (e) => e.target.transaction.abort();
  });
}

const extraDBPromises = {};
function getDBFor(src) {
  if (src === primarySrc && db) return Promise.resolve(db);
  if (src === "user" && userDB) return Promise.resolve(userDB);
  if (!extraDBPromises[src]) {
    extraDBPromises[src] = openExistingDB(src); // db names match: 'test' / 'user'
  }
  return extraDBPromises[src];
}

function readAllFromStore(idb, store) {
  return new Promise((resolve, reject) => {
    if (!idb.objectStoreNames.contains(store)) return resolve([]);
    const req = idb.transaction(store, "readonly").objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

async function readPairRecords(src) {
  try {
    const idb = await getDBFor(src);
    const records = await readAllFromStore(idb, storeNameFor(src));
    return records
      .filter(
        (r) => Number(r.sourceSubjectId) === subject && Number(r.targetSubjectId) === targetSubjectId
      )
      .map((r) => ({ ...r, _src: src }));
  } catch (err) {
    console.warn(`Could not read '${src}' records for search:`, err);
    return [];
  }
}

async function loadTopicNames() {
  if (topicNames) return topicNames;
  topicNames = new Map();
  try {
    const idb = await openExistingDB("topic");
    const topics = await readAllFromStore(idb, "topicData");
    idb.close();
    topics.forEach((t) => topicNames.set(String(t.id), t.name));
  } catch (err) {
    console.warn("Could not read topic names:", err);
  }
  return topicNames;
}

function loadAllLevelsData() {
  if (!allLevelsPromise) {
    allLevelsPromise = Promise.all([
      readPairRecords("test"),
      readPairRecords("user"),
      loadTopicNames(),
    ]).then(([levelRecords, userRecords]) => {
      allLevelsData = levelRecords.concat(userRecords);
      return allLevelsData;
    });
  }
  return allLevelsPromise;
}

function invalidateAllLevelsData() {
  allLevelsPromise = null;
  allLevelsData = null;
}

function levelLabel(item) {
  if (item._src === "user") return "User Defined";
  return (topicNames && topicNames.get(String(item.topicId))) || `Level ${item.topicId}`;
}

function escapeHtml(text) {
  return String(text ?? "").replace(/[&<>"']/g, (ch) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]
  ));
}

// Apply pending changes to data before rendering/searching
function applyPendingChanges(data) {
  // Create a deep copy of the data array
  const dataWithChanges = data.map(item => ({ ...item }));

  // Apply favorite changes
  changeFavDataState.forEach(change => {
    const item = dataWithChanges.find(d => isSameRecord(d, change));
    if (item) {
      item.isFav = change.isFav;
    }
  });

  // Apply skip changes
  changeSkipDataState.forEach(change => {
    const item = dataWithChanges.find(d => isSameRecord(d, change));
    if (item) {
      item.isSkip = change.isSkip;
    }
  });

  // Apply showInDays changes
  showInDaysDataState.forEach(change => {
    const item = dataWithChanges.find(d => isSameRecord(d, change));
    if (item) {
      item.showInDays = change.value;
    }
  });

  return dataWithChanges;
}

// showLevel: add the level name under each value (used for search results across levels)
function renderRows(data, showLevel = false) {
  const dataTable = document.getElementById("dataTable");
  const tbody = dataTable.querySelector("tbody");
  tbody.innerHTML = "";

  // Apply pending changes before rendering
  const dataWithChanges = applyPendingChanges(data);

  let idNumber = 1;
  dataWithChanges.forEach((rowData) => {
    const row = appendData(rowData, idNumber, showLevel);
    tbody.appendChild(row);
    idNumber++;
  });
}

function filterByView(data, viewType) {
  switch (viewType) {
    case "fav":
      return data.filter((item) => item.isFav);
    case "skip":
      return data.filter((item) => item.isSkip);
    case "current":
      return data.filter((item) => item?.showInDays == 0);
    case "red":
      return data.filter(
        (item) => String(item?.status || '').toUpperCase().charAt(0) === 'R'
      );
    default:
      return data;
  }
}

async function renderView(viewType = "all") {
  if (!db) {
    console.error("Database is not open yet.");
    return;
  }

  try {
    const allData = await getData();
    const filteredData = filterByView(allData, viewType);

    currentViewType = viewType;
    currentViewData = filteredData;

    // An active search shows matches from all levels instead of the opened level
    const searchInput = document.getElementById("recordSearchInput");
    if (searchInput && searchInput.value.trim()) {
      handleSearchInput();
    } else {
      renderRows(filteredData);
    }
  } catch (error) {
    console.error("Error rendering data:", error);
  }
}

function displayData() {
  renderView("all");
}

function displayFavData() {
  renderView("fav");
}

function displaySkipData() {
  renderView("skip");
}

function displayCurrentData() {
  renderView("current");
}

function displayRedData() {
  renderView("red");
}

// Applies `mutate` to the stored record of a pending change, or deletes it when
// `mutate` is null. Resolves when the write is committed.
function updateRecord(change, mutate) {
  return getDBFor(change._src).then((idb) => new Promise((resolve, reject) => {
    const store = storeNameFor(change._src);
    const transaction = idb.transaction(store, "readwrite");
    const objectStore = transaction.objectStore(store);

    const request = objectStore.get(change.id);
    request.onsuccess = () => {
      const record = request.result;
      if (!record) return;
      if (mutate) {
        mutate(record);
        objectStore.put(record);
      } else {
        objectStore.delete(change.id);
      }
    };
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  }));
}

function updateFavoritesTable(db) {
  const transaction = db.transaction(storeName, "readonly");
  const objectStore = transaction.objectStore(storeName);
  const favoritesTable = document.getElementById("favoritesTable");
  const favoritesTbody = favoritesTable.querySelector("tbody");

  // Clear existing favorite table rows
  favoritesTbody.innerHTML = "";

  // Specify the subjectId and topicId you want to search for
  var subjectId = subject; // Change this to the subjectId you want to search for
  var topicId = topic; // Change this to the topicId you want to search for

  // Create a range for the compound index
  if (topic == 0) {
    var range = IDBKeyRange.only([subjectId, targetSubjectId]);
  } else {
    var range = IDBKeyRange.only([subjectId, targetSubjectId, topicId]);
  }
  // Use the compound index for the search
  var request = objectStore.index(index);

  request.openCursor(range).onsuccess = (event) => {
    const cursor = event.target.result;
    if (cursor) {
      const data = cursor.value;
      if (data.isFav) {
        const favoritesRow = document.createElement("tr");
        favoritesRow.innerHTML = `
                            <td>${data.id}</td>
                            <td>${data.source}</td>
                            <td>${data.target}</td>
                        `;
        favoritesTbody.appendChild(favoritesRow);
      }
      cursor.continue();
    }
  };
}

function getSelectedOptionText() {
  const selectedOption = document.querySelector(".filter-option.selected");

  if (selectedOption) {
    return selectedOption.id;
  } else {
    // Return a default value or handle the case when no option is selected
    return null;
  }
}

function loadUpdatedTable() {
  if (myParam == "1") {
    displayData();
  } else if (myParam == "2") {
    displayFavData();
  } else if (myParam == "3") {
    displaySkipData();
  } else if (myParam == "4") {
    displayCurrentData();
  } else if (myParam == "6") {
    displayRedData();
  }
}

async function updateData() {
  try {
    // Deletes go last so they win over other edits of the same record
    await Promise.all([
      ...changeFavDataState.map((item) => updateRecord(item, (rec) => { rec.isFav = item.isFav; })),
      ...changeSkipDataState.map((item) => updateRecord(item, (rec) => { rec.isSkip = item.isSkip; })),
      ...showInDaysDataState.map((item) => updateRecord(item, (rec) => { rec.showInDays = parseInt(item.value || 0); })),
      ...deleteData.map((item) => updateRecord(item, null)),
    ]);

    showInDaysDataState = [];
    hideUpdateOption();
    invalidateAllLevelsData();
    loadUpdatedTable();
    showToast("Data updated !!");
    countTotalUserData();
  } catch (error) {
    showToast(error?.message || "Update failed !!");
  }
}

function undoData() {
  showInDaysDataState = [];
  hideUpdateOption(); // also clears the fav/skip/delete changes
  loadUpdatedTable(); // re-render from the database
}

function getStatusTextColor(status) {
  switch (String(status || '').toUpperCase().charAt(0)) {
    case 'G': return '#1e7e34';
    case 'Y': return '#d97706';
    case 'R': return '#c0392b';
    case 'N': return '#000000';
    default: return null;
  }
}

// Adds or removes a pending change for this record (a second toggle undoes the first).
function togglePendingChange(list, data, change) {
  const index = list.findIndex((item) => isSameRecord(item, data));
  if (index >= 0) {
    list.splice(index, 1);
  } else {
    list.push({ id: data.id, _src: data._src, ...change });
  }
  changeUpdateOption();
}

// Original (unsaved) record, to tell whether an edit returns to the stored value
function findOriginalRecord(data) {
  return currentViewData.find((item) => isSameRecord(item, data))
    || (allLevelsData || []).find((item) => isSameRecord(item, data));
}

function appendData(data, idNumber, showLevel = false) {

  const row = document.createElement("tr");

  // Check if item is marked for deletion
  const isMarkedForDelete = deleteData.some(item => isSameRecord(item, data));

  const recordTitle = encodeURIComponent(value == 'true' ? (data.target || '') : (data.source || ''));

  const statusColor = getStatusTextColor(data?.status);
  const hasMnemonic = !!(data?.mnemonic_text || data?.mnemonic_image);
  const cellStyle = statusColor
    ? `color:${statusColor};font-weight:500;`
    : (data?.fileName ? 'color:#00569d;font-weight:500;'
      : (hasMnemonic ? 'color:#00569d;font-weight:700;' : ''));

  row.innerHTML = `
    <td style="${cellStyle}">${idNumber}</td>
    <td style="${cellStyle}">
      <a href="#" onclick="event.preventDefault(); window.location.href='retentionHub.html?id=${data.id}&src=${data._src}&title=${recordTitle}'" style="color: inherit; text-decoration: underline; cursor: pointer;">
        ${hasMnemonic ? "*" : ""}${value == "true" ? data.target : data.source}
      </a>
      ${showLevel ? `<small class="record-level-tag">${escapeHtml(levelLabel(data))}</small>` : ""}
    </td>
    <td><input type="number" style="width: 60px;" class="showInDays" value="${data.showInDays}" /></td>
    <td><input type="checkbox" class="favorite" ${data.isFav ? "checked" : ""} /></td>
    <td><input type="checkbox" class="skip" ${data.isSkip ? "checked" : ""} /></td>
    <td><input type="checkbox" class="delete" ${isMarkedForDelete ? "checked" : ""}/></td>
`;

  row.querySelector('input[type="checkbox"].favorite').addEventListener("change", (event) => {
    togglePendingChange(changeFavDataState, data, { isFav: event.target.checked });
  });

  row.querySelector('input[type="checkbox"].skip').addEventListener("change", (event) => {
    togglePendingChange(changeSkipDataState, data, { isSkip: event.target.checked });
  });

  row.querySelector('input[type="checkbox"].delete').addEventListener("change", () => {
    togglePendingChange(deleteData, data, {});
  });

  const showInDaysInput = row.querySelector("input.showInDays");

  // Add an event listener to the showInDays input
  showInDaysInput.addEventListener("input", (e) => {
    let value = parseInt(e.target.value);
    if (value < 0) {
      e.target.value = 0;
    } else if (value > 99) {
      e.target.value = 99;
    } else {
      e.target.value = value;
    }

    value = parseInt(e.target.value);

    // Compare with the stored value (before pending changes)
    const originalItem = findOriginalRecord(data);
    const originalValue = originalItem ? originalItem.showInDays : data.showInDays;

    showInDaysDataState = showInDaysDataState.filter((item) => !isSameRecord(item, data));
    if (originalValue != value) {
      showInDaysDataState.push({ id: data.id, _src: data._src, value: value || 0 });
    }

    changeUpdateOption();

  });

  return row;
}

// Empty search shows the opened level. A search term matches records of
// ALL levels plus user data of the language pair (still honouring the Show Fav/Skip/... view).
async function handleSearchInput() {
  const input = document.getElementById("recordSearchInput");
  const term = (input?.value || "").trim().toLowerCase();

  if (!term) {
    renderRows(currentViewData);
    return;
  }

  const data = await loadAllLevelsData();
  if ((input.value || "").trim().toLowerCase() !== term) return; // a newer keystroke renders instead

  const matches = (text) => String(text ?? "").toLowerCase().includes(term);
  const filtered = filterByView(data, currentViewType).filter(
    (item) => matches(item.source) || matches(item.target)
  );

  renderRows(filtered, true);
}

const searchInputEl = document.getElementById("recordSearchInput");
if (searchInputEl) {
  searchInputEl.addEventListener("input", handleSearchInput);
}

// Coming back from the Retention Hub with the browser's back button restores this page
// from the back/forward cache: no script runs and the table (and search cache) would show
// the values from before the edit. Reload them from the database.
window.addEventListener("pageshow", (event) => {
  if (!event.persisted || !db) return;
  invalidateAllLevelsData();
  loadUpdatedTable();
});

function changeUpdateOption() {
  if (
    changeFavDataState.length > 0 ||
    changeSkipDataState.length > 0 ||
    deleteData.length > 0 ||
    showInDaysDataState.length > 0
  ) {
    displayUpdateOption();
  } else {
    hideUpdateOption();
  }
}

function displayUpdateOption() {
  const updateIcons = document.querySelectorAll(".update-icon");
  // Loop through all the elements with the class "update-icon"
  updateIcons.forEach(function (updateIcon) {
    updateIcon.style.display = "block"; // To make the element visible
  });
}

function hideUpdateOption() {
  const updateIcons = document.querySelectorAll(".update-icon");
  // Loop through all the elements with the class "update-icon"
  updateIcons.forEach(function (updateIcon) {
    updateIcon.style.display = "none"; // To make the element visible
  });

  changeFavDataState.length = 0;
  changeSkipDataState.length = 0;
  deleteData.length = 0;
}

async function search() {
  try {
    const jsonArray = await getData();
    // Get the search term from the input field
    const searchTerm = document.getElementById("searchInput").value;
    // Initialize an array to store matching objects
    const matchingObjects = [];

    // Create a regular expression pattern using the search term and make it case-insensitive
    const regex = new RegExp(searchTerm, "i");

    const transaction = db.transaction(storeName, "readonly");
    const objectStore = transaction.objectStore(storeName);
    const dataTable = document.getElementById("dataTable");

    const tbody = dataTable.querySelector("tbody");
    tbody.innerHTML = "";

    // Iterate through the JSON array to find objects with matching "source" or "target" properties
    for (const obj of jsonArray) {
      if (regex.test(obj.source) || regex.test(obj.target)) {
        matchingObjects.push(obj);
        const row = appendData(obj);
        tbody.appendChild(row);
      }
    }

    if (!searchTerm) {
      loadUpdatedTable();
    }

    // var navbarToggle = document.querySelector(".navbar-toggler");
    // var navbarCollapse = document.querySelector(".navbar-collapse");

    // if (navbarCollapse.classList.contains("show")) {
    //   navbarCollapse.classList.remove("show");
    // } else {
    //   navbarCollapse.classList.add("show");
    // }
  } catch (error) {
    console.error("Error getting data:", error);
  }
}

async function getData() {
  if (!db) {
    console.error("Database is not open yet.");
    throw new Error("Database is not open yet.");
  }

  const transaction = db.transaction(storeName, "readonly");
  const objectStore = transaction.objectStore(storeName);
  const dataTable = document.getElementById("dataTable");
  const tbody = dataTable.querySelector("tbody");
  tbody.innerHTML = "";

  return new Promise((resolve, reject) => {
    let allData = [];

    // Specify the subjectId and topicId you want to search for
    var subjectId = subject; // Change this to the subjectId you want to search for
    var topicId = topic; // Change this to the topicId you want to search for

    // Create a range for the compound index
    if (topic == 0) {
      var range = IDBKeyRange.only([subjectId, targetSubjectId]);
    } else {
      var range = IDBKeyRange.only([subjectId, targetSubjectId, topicId]);
    }
    // Use the compound index for the search
    var request = objectStore.index(index);

    const req = request.getAll(range);

    req.onsuccess = (event) => {
      allData = event.target.result.map((item) => ({ ...item, _src: primarySrc }));
      resolve(allData);
    };

    req.onerror = (event) => {
      console.error("Error fetching data:", event.target.error);
      reject(event.target.error);
    };
  });
}
async function addUserData(newData) {
  if (!userDB) {
    console.error("Database is not open yet.");
    throw new Error("Database is not open yet.");
  }

  let maxIdNumber = 0;

  const transaction = userDB.transaction(["userData", "userData"], "readwrite");
  const objectStore = transaction.objectStore("userData");
  const objectStore1 = transaction.objectStore("userData");

  // Function to handle cursor iteration
  const getMaxId = () => {
    return new Promise((resolve, reject) => {
      const request1 = objectStore1.openCursor();
      request1.onsuccess = (event) => {
        const cursor1 = event.target.result;
        if (cursor1) {
          const data = cursor1.value;
          console.log(data, '--');
          if (data.id > maxIdNumber) {
            maxIdNumber = data.id;
          }
          cursor1.continue(); // Move to the next item
        } else {
          resolve(maxIdNumber);
        }
      };
      request1.onerror = () => {
        reject("Error while retrieving data !!");
      };
    });
  };

  try {
    maxIdNumber = await getMaxId();
    console.log(maxIdNumber);

    // Count the number of records
    const countRequest = objectStore.count();
    const recordCount = await new Promise((resolve, reject) => {
      countRequest.onsuccess = (event) => resolve(event.target.result);
      countRequest.onerror = (event) => reject(event.target.error);
    });

    newData["id"] = maxIdNumber + 1;
    const request = objectStore.add(newData);

    request.onsuccess = (event) => {
      console.log("Data added successfully.");
      showToast("Data added !!");
      invalidateAllLevelsData();
      if (topic == 0) {
        loadUpdatedTable();
      }
      countTotalUserData();
    };

    request.onerror = (event) => {
      console.error("Error adding data: " + event.target.error);
    };

    transaction.oncomplete = () => {
      console.log("Transaction completed successfully.");
    };

    transaction.onerror = (event) => {
      console.error("Transaction error: " + event.target.error);
    };

  } catch (error) {
    console.error("Error in showInDays update !", error);
    showToast("Error while retrieving data !!");
  }
}

