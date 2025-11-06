//obtener todos los botones
const numberOfDrumButtons = document.querySelectorAll(".drum").length;
let volume = 0.8; // Volumen inicial

// Variables para grabación
let isRecording = false;
let recording = [];
let recordingStartTime = 0;
let savedSets = JSON.parse(localStorage.getItem('drumSets')) || [];

// Variables para modo desafío
let challengeMode = false;
let currentSequence = [];
let playerSequence = [];
let sequenceIndex = 0;
let challengeScore = 0;
let challengeLevel = 1;
let showingSequence = false;

//Volumen
document.getElementById("volume").addEventListener("input", function(e) {
  volume = parseFloat(e.target.value);
});

//Jam Mode Button
document.getElementById("jam-button").addEventListener("click", function(){
  const sound = ['w', 'a', 's', 'd', 'j', 'k', 'l'];
  const randomSound = sound[Math.floor(Math.random() * sound.length)];
  makeSound(randomSound);
  buttonAnimation(randomSound);
  showSoundName(randomSound);
});

// === FUNCIONALIDAD DE GRABACIÓN ===
document.getElementById("record-button").addEventListener("click", function() {
  if (!isRecording) {
    startRecording();
  } else {
    stopRecording();
  }
});

document.getElementById("play-recording-button").addEventListener("click", function() {
  if (recording.length > 0) {
    playRecording();
  }
});

document.getElementById("save-recording-button").addEventListener("click", function() {
  if (recording.length > 0) {
    saveRecording();
  }
});

function startRecording() {
  isRecording = true;
  recording = [];
  recordingStartTime = Date.now();
  
  document.getElementById("record-button").textContent = "⏹️ Parar Grabación";
  document.getElementById("record-button").style.backgroundColor = "#ff4444";
  document.getElementById("recording-status").textContent = "🔴 GRABANDO...";
  document.getElementById("recording-status").style.display = "block";
}

function stopRecording() {
  isRecording = false;
  
  document.getElementById("record-button").textContent = "🔴 Grabar";
  document.getElementById("record-button").style.backgroundColor = "#DA0463";
  document.getElementById("recording-status").textContent = "⏹️ Grabación detenida";
  
  if (recording.length > 0) {
    document.getElementById("play-recording-button").disabled = false;
    document.getElementById("save-recording-button").disabled = false;
    setTimeout(() => {
      document.getElementById("recording-status").style.display = "none";
    }, 2000);
  }
}

function playRecording() {
  if (recording.length === 0) return;
  
  document.getElementById("recording-status").textContent = "▶️ Reproduciendo grabación...";
  document.getElementById("recording-status").style.display = "block";
  
  recording.forEach((note, index) => {
    setTimeout(() => {
      makeSound(note.key);
      buttonAnimation(note.key);
      showSoundName(note.key);
      
      if (index === recording.length - 1) {
        setTimeout(() => {
          document.getElementById("recording-status").style.display = "none";
        }, 500);
      }
    }, note.timing);
  });
}

function saveRecording() {
  if (recording.length === 0) return;
  
  const setName = prompt("Ingresa un nombre para tu set:") || `Set ${savedSets.length + 1}`;
  
  const newSet = {
    name: setName,
    recording: [...recording],
    date: new Date().toLocaleString(),
    duration: recording[recording.length - 1]?.timing || 0
  };
  
  savedSets.push(newSet);
  localStorage.setItem('drumSets', JSON.stringify(savedSets));
  updateSavedSetsList();
  
  document.getElementById("recording-status").textContent = `💾 Set "${setName}" guardado!`;
  setTimeout(() => {
    document.getElementById("recording-status").style.display = "none";
  }, 2000);
}

function updateSavedSetsList() {
  const setsList = document.getElementById("sets-list");
  setsList.innerHTML = "";
  
  if (savedSets.length === 0) {
    setsList.innerHTML = "<p>No hay sets guardados</p>";
    return;
  }
  
  savedSets.forEach((set, index) => {
    const setDiv = document.createElement("div");
    setDiv.className = "saved-set";
    setDiv.innerHTML = `
      <span class="set-name">${set.name}</span>
      <span class="set-info">(${set.date} - ${Math.round(set.duration/1000)}s)</span>
      <button onclick="playSavedSet(${index})">▶️</button>
      <button onclick="deleteSavedSet(${index})">🗑️</button>
    `;
    setsList.appendChild(setDiv);
  });
}

function playSavedSet(index) {
  const set = savedSets[index];
  if (!set) return;
  
  document.getElementById("recording-status").textContent = `▶️ Reproduciendo "${set.name}"...`;
  document.getElementById("recording-status").style.display = "block";
  
  set.recording.forEach((note, noteIndex) => {
    setTimeout(() => {
      makeSound(note.key);
      buttonAnimation(note.key);
      showSoundName(note.key);
      
      if (noteIndex === set.recording.length - 1) {
        setTimeout(() => {
          document.getElementById("recording-status").style.display = "none";
        }, 500);
      }
    }, note.timing);
  });
}

function deleteSavedSet(index) {
  if (confirm("¿Estás seguro de que quieres eliminar este set?")) {
    savedSets.splice(index, 1);
    localStorage.setItem('drumSets', JSON.stringify(savedSets));
    updateSavedSetsList();
  }
}

// === FUNCIONALIDAD DE MODO DESAFÍO ===
document.getElementById("challenge-button").addEventListener("click", function() {
  if (!challengeMode) {
    startChallenge();
  }
});

document.getElementById("stop-challenge-button").addEventListener("click", function() {
  if (challengeMode) {
    stopChallenge();
  }
});

function startChallenge() {
  challengeMode = true;
  challengeScore = 0;
  challengeLevel = 1;
  playerSequence = [];
  sequenceIndex = 0;
  
  document.getElementById("challenge-button").disabled = true;
  document.getElementById("stop-challenge-button").disabled = false;
  document.getElementById("challenge-display").style.display = "block";
  
  updateChallengeDisplay();
  generateNewSequence();
}

function stopChallenge() {
  challengeMode = false;
  showingSequence = false;
  
  document.getElementById("challenge-button").disabled = false;
  document.getElementById("stop-challenge-button").disabled = true;
  document.getElementById("challenge-display").style.display = "none";
  
  alert(`¡Desafío terminado! Puntuación final: ${challengeScore} - Nivel alcanzado: ${challengeLevel}`);
}

function generateNewSequence() {
  const drums = ['w', 'a', 's', 'd', 'j', 'k', 'l'];
  currentSequence = [];
  
  const sequenceLength = Math.min(3 + challengeLevel, 8);
  
  for (let i = 0; i < sequenceLength; i++) {
    const randomDrum = drums[Math.floor(Math.random() * drums.length)];
    currentSequence.push(randomDrum);
  }
  
  playerSequence = [];
  sequenceIndex = 0;
  showSequence();
}

function showSequence() {
  showingSequence = true;
  document.getElementById("challenge-sequence").innerHTML = "¡Memoriza la secuencia!";
  
  currentSequence.forEach((drum, index) => {
    setTimeout(() => {
      makeSound(drum);
      buttonAnimation(drum);
      showSoundName(drum);
      
      if (index === currentSequence.length - 1) {
        setTimeout(() => {
          showingSequence = false;
          document.getElementById("challenge-sequence").innerHTML = "¡Ahora repite la secuencia!";
        }, 800);
      }
    }, (index + 1) * 800);
  });
}

function checkChallengeInput(key) {
  if (!challengeMode || showingSequence) return;
  
  if (key === currentSequence[sequenceIndex]) {
    sequenceIndex++;
    playerSequence.push(key);
    
    if (sequenceIndex === currentSequence.length) {
      // Secuencia completada correctamente
      challengeScore += challengeLevel * 10;
      challengeLevel++;
      
      document.getElementById("challenge-sequence").innerHTML = "¡Correcto! Preparando siguiente nivel...";
      
      setTimeout(() => {
        updateChallengeDisplay();
        generateNewSequence();
      }, 1500);
    }
  } else {
    // Error en la secuencia
    document.getElementById("challenge-sequence").innerHTML = `❌ ¡Error! La tecla correcta era: ${currentSequence[sequenceIndex].toUpperCase()}`;
    
    setTimeout(() => {
      stopChallenge();
    }, 2000);
  }
}

function updateChallengeDisplay() {
  document.getElementById("challenge-score").textContent = `Puntuación: ${challengeScore}`;
  document.getElementById("challenge-level").textContent = `Nivel: ${challengeLevel}`;
}

// detectar clicks del mouse
for (let i = 0; i < numberOfDrumButtons; i++) {
  document.querySelectorAll(".drum")[i].addEventListener("click", function() {
    const key = this.innerHTML;
    makeSound(key);
    buttonAnimation(key);
    showSoundName(key);
    
    // Grabar si está en modo grabación
    if (isRecording) {
      const currentTime = Date.now() - recordingStartTime;
      recording.push({ key: key, timing: currentTime });
    }
    
    // Verificar input del desafío
    checkChallengeInput(key);
  });
}

// detectar teclas presionadas
document.addEventListener("keypress", function(event) {
  const key = event.key.toLowerCase();
  if (["w", "a", "s", "d", "j", "k", "l"].includes(key)) {
    makeSound(key);
    buttonAnimation(key);
    showSoundName(key);
    
    // Grabar si está en modo grabación
    if (isRecording) {
      const currentTime = Date.now() - recordingStartTime;
      recording.push({ key: key, timing: currentTime });
    }
    
    // Verificar input del desafío
    checkChallengeInput(key);
  }
});

//funcion para reproducir sonido y el control de volumen
function makeSound(key) {
  let audio;
  switch (key) {
    case "w": 
      audio = new Audio("/games/drumkit/sounds/tom-1.mp3");
      break;
    case "a":
      audio = new Audio("/games/drumkit/sounds/tom-2.mp3");
      break;
    case "s":
      audio = new Audio("/games/drumkit/sounds/tom-3.mp3");
      break;
    case "d":
      audio = new Audio("/games/drumkit/sounds/tom-4.mp3");
      break;
    case "j":
      audio = new Audio("/games/drumkit/sounds/snare.mp3");
      break;
    case "k":
      audio = new Audio("/games/drumkit/sounds/crash.mp3");
      break;
    case "l":
      audio = new Audio("/games/drumkit/sounds/kick-bass.mp3");
      break;
    default:
      console.log(key);
      return;
  }
  audio.volume = volume;
  audio.play().catch(error => console.error("Error al reproducir el sonido:", error));
}

//funcion para animacion de botones
function buttonAnimation(currentKey) {
  const activeButton = document.querySelector("." + currentKey);
  if (!activeButton) return; // Salir si el botón no existe
  activeButton.classList.add("pressed");
  setTimeout(() => {
    activeButton.classList.remove("pressed");
  }, 150);
}

//funcion para mostrar el nombre del sonido
function showSoundName(key) {
  const soundDisplay = document.getElementById("sound-display");
  const button = document.querySelector("." + key);
  const soundName = button ? button.getAttribute("data-sound") : "Desconocido";
  
  soundDisplay.innerText = "Sonido: " + soundName;
  soundDisplay.style.opacity = 1;
  setTimeout(() => {
    soundDisplay.style.opacity = 0;
  }, 1000);
}

// Inicializar la lista de sets guardados al cargar la página
document.addEventListener('DOMContentLoaded', function() {
  updateSavedSetsList();
});