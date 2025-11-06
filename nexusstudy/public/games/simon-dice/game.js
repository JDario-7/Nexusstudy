// game.js - Lógica del juego Simon Dice con localStorage

var buttonColours = ["red", "blue", "green", "yellow"];
var gamePattern = [];
var userClickedPattern = [];
var started = false;
var level = 0;

// Elementos del DOM
var $highScore, $totalGames, $gamesWon, $currentStreak, $currentLevel;
var $resetStatsBtn, $refreshStatsBtn;

// Sistema de Dificultad
var difficultyLevel = "normal";
var difficultySettings = {
  easy: {
    name: "Principiante",
    sequenceSpeed: 800,
    responseTime: 5000,
    color: "#4CAF50",
    description: "Velocidad lenta, más tiempo para responder"
  },
  normal: {
    name: "Normal", 
    sequenceSpeed: 600,
    responseTime: 3000,
    color: "#2196F3",
    description: "Velocidad estándar del juego"
  },
  hard: {
    name: "Difícil",
    sequenceSpeed: 400,
    responseTime: 2000,
    color: "#FF9800",
    description: "Velocidad rápida, menos tiempo para responder"
  },
  extreme: {
    name: "Extremo",
    sequenceSpeed: 250,
    responseTime: 1500,
    color: "#F44336",
    description: "Solo para expertos"
  }
};

// Variables para el temporizador
var responseTimer;
var timeLeft = 0;
var waitingForInput = false;

// Elementos DOM para la dificultad
var $difficultySelector, $difficultyInfo, $timerDisplay;

// Inicializar cuando el documento esté listo
$(document).ready(function() {
  // Inicializar elementos DOM
  $highScore = $("#high-score");
  $totalGames = $("#total-games");
  $gamesWon = $("#games-won");
  $currentStreak = $("#current-streak");
  $currentLevel = $("#current-level");
  $resetStatsBtn = $("#reset-stats");
  $refreshStatsBtn = $("#refresh-stats");
  
  $difficultySelector = $("#difficulty-selector");
  $difficultyInfo = $("#difficulty-info");
  $timerDisplay = $("#timer-display");
  
  // Eventos para botones de estadísticas
  $resetStatsBtn.click(function() {
    resetGameStats();
  });
  
  $refreshStatsBtn.click(function() {
    loadCurrentStats();
  });
  
  // Event listener para cambio de dificultad
  $difficultySelector.change(function() {
    changeDifficulty($(this).val());
  });
  
  // Inicializar displays
  updateLevelDisplay();
  loadCurrentStats();
  updateDifficultyDisplay();
  
  console.log("Simon Dice cargado - Todas las funcionalidades activas");
});

// Iniciar el juego con cualquier tecla
$(document).keypress(function() {
  if (!started) {
    level = 0;
    gamePattern = [];
    $("#level-title").text("Nivel " + level);
    nextSequence();
    started = true;
    waitingForInput = false;
    updateLevelDisplay();
    console.log("Juego iniciado/reiniciado");
  }
});

// Manejar clics en los botones de colores
$(".btn").click(function() {
  if (started && waitingForInput) {
    var userChosenColour = $(this).attr("id");
    userClickedPattern.push(userChosenColour);

    playSound(userChosenColour);
    animatePress(userChosenColour);

    checkAnswer(userClickedPattern.length - 1);
  }
});

// Verificar la respuesta del usuario
function checkAnswer(currentLevel) {
  if (gamePattern[currentLevel] === userClickedPattern[currentLevel]) {
    if (userClickedPattern.length === gamePattern.length) {
      clearTimeout(responseTimer);
      waitingForInput = false;
      if ($timerDisplay.length) $timerDisplay.html('✅ ¡Correcto!');
      setTimeout(function () {
        nextSequence();
      }, 1000);
    }
  } else {
    // Game Over
    clearTimeout(responseTimer);
    waitingForInput = false;
    playSound("wrong");
    $("body").addClass("game-over");
    $("#level-title").text("Fin del Juego - Nivel " + level + " - Presiona Una Tecla Para Reiniciar");

    setTimeout(function () {
      $("body").removeClass("game-over");
    }, 200);

    updateGameStats(level, true, false);
    startOver();
  }
}

// Generar la siguiente secuencia
function nextSequence() {
  clearTimeout(responseTimer);
  userClickedPattern = [];
  level++;
  $("#level-title").text("Nivel " + level);
  updateLevelDisplay();
  
  var randomNumber = Math.floor(Math.random() * 4);
  var randomChosenColour = buttonColours[randomNumber];
  gamePattern.push(randomChosenColour);

  // Animación y sonido
  $("#" + randomChosenColour).fadeIn(100).fadeOut(100).fadeIn(100);
  playSound(randomChosenColour);
  
  // Iniciar temporizador de respuesta
  setTimeout(function() {
    waitingForInput = true;
    startResponseTimer();
  }, 600);
}

// Animar el botón cuando se presiona
function animatePress(currentColor) {
  $("#" + currentColor).addClass("pressed");
  setTimeout(function () {
    $("#" + currentColor).removeClass("pressed");
  }, 100);
}

// Reproducir sonidos del juego
function playSound(name) {
  try {
    var audio = new Audio("/games/simon-dice/sounds/" + name + ".mp3");
    audio.play().catch(function(error) {
      console.log("Sonido no disponible:", name);
    });
  } catch (error) {
    console.log("Error audio:", error);
  }
}

// Reiniciar el juego
function startOver() {
  level = 0;
  gamePattern = [];
  userClickedPattern = [];
  started = false;
  waitingForInput = false;
  clearTimeout(responseTimer);
  timeLeft = 0;
  updateLevelDisplay();
  updateTimerDisplay();
}

// ============================================
// SISTEMA DE ESTADÍSTICAS CON LOCALSTORAGE
// ============================================

// Actualizar estadísticas
function updateGameStats(finalLevel, gameEnded, won) {
  // Cargar stats desde localStorage
  let stats = JSON.parse(localStorage.getItem('simonDiceStats')) || {
    highScore: 0,
    totalGames: 0,
    gamesWon: 0,
    currentStreak: 0
  };
  
  if (gameEnded) {
    stats.totalGames++;
    
    if (finalLevel > stats.highScore) {
      stats.highScore = finalLevel;
    }
    
    if (won) {
      stats.gamesWon++;
      stats.currentStreak++;
    } else {
      stats.currentStreak = 0;
    }
    
    // Guardar en localStorage
    localStorage.setItem('simonDiceStats', JSON.stringify(stats));
    updateStatsDisplay(stats);
  }
}

// Actualizar display de estadísticas
function updateStatsDisplay(stats) {
  if ($highScore.length) $highScore.text(stats.highScore);
  if ($totalGames.length) $totalGames.text(stats.totalGames);
  if ($gamesWon.length) $gamesWon.text(stats.gamesWon);
  if ($currentStreak.length) $currentStreak.text(stats.currentStreak);
}

// Actualizar display del nivel actual
function updateLevelDisplay() {
  if ($currentLevel && $currentLevel.length) {
    $currentLevel.text(level);
  }
}

// Reiniciar estadísticas
function resetGameStats() {
  if (confirm("¿Reiniciar todas las estadísticas?")) {
    const stats = {
      highScore: 0,
      totalGames: 0,
      gamesWon: 0,
      currentStreak: 0
    };
    localStorage.setItem('simonDiceStats', JSON.stringify(stats));
    updateStatsDisplay(stats);
    alert("Estadísticas reiniciadas");
  }
}

// Cargar estadísticas actuales
function loadCurrentStats() {
  const stats = JSON.parse(localStorage.getItem('simonDiceStats')) || {
    highScore: 0,
    totalGames: 0,
    gamesWon: 0,
    currentStreak: 0
  };
  updateStatsDisplay(stats);
}

// ============================================
// SISTEMA DE DIFICULTAD
// ============================================

// Cambiar nivel de dificultad
function changeDifficulty(newDifficulty) {
  if (!started) {
    difficultyLevel = newDifficulty;
    updateDifficultyDisplay();
    console.log("Dificultad cambiada a:", difficultySettings[difficultyLevel].name);
  } else {
    alert("No puedes cambiar la dificultad durante el juego");
    $difficultySelector.val(difficultyLevel);
  }
}

// Actualizar display de dificultad
function updateDifficultyDisplay() {
  const currentDiff = difficultySettings[difficultyLevel];
  if ($difficultyInfo.length) {
    $difficultyInfo.html(`
      <span style="color: ${currentDiff.color}; font-weight: bold;">${currentDiff.name}</span><br>
      <small>${currentDiff.description}</small>
    `);
  }
}

// Temporizador de respuesta
function startResponseTimer() {
  const responseTime = difficultySettings[difficultyLevel].responseTime;
  timeLeft = responseTime / 1000;
  
  updateTimerDisplay();
  
  responseTimer = setInterval(function() {
    timeLeft -= 0.1;
    updateTimerDisplay();
    
    if (timeLeft <= 0) {
      clearInterval(responseTimer);
      waitingForInput = false;
      // Tiempo agotado - game over
      playSound("wrong");
      $("body").addClass("game-over");
      $("#level-title").text("Tiempo Agotado - Nivel " + level + " - Presiona Una Tecla Para Reiniciar");
      setTimeout(function () {
        $("body").removeClass("game-over");
      }, 200);
      updateGameStats(level, true, false);
      startOver();
    }
  }, 100);
}

// Actualizar display del temporizador
function updateTimerDisplay() {
  if ($timerDisplay.length && started && waitingForInput) {
    const seconds = Math.max(0, timeLeft).toFixed(1);
    const currentDiff = difficultySettings[difficultyLevel];
    $timerDisplay.html(`⏱️ <span style="color: ${currentDiff.color}">${seconds}s</span>`);
    
    if (timeLeft <= 1 && timeLeft > 0) {
      $timerDisplay.find('span').css('color', '#FF4444');
    }
  } else if ($timerDisplay.length) {
    $timerDisplay.html('');
  }
}