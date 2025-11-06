// Variables para el récord de victorias
let player1Wins = 0;
let player2Wins = 0;
let ties = 0;

// Función para lanzar los dados
function rollDice() {
    // Generar número aleatorio para el dado 1
    let randomNumber1 = Math.floor(Math.random() * 6) + 1;
    let randomDiceImage = "dice" + randomNumber1 + ".png";
    let randomImageSource = "/games/dice-game/images/" + randomDiceImage;

    // Cambiar la imagen del dado 1 usando jQuery
    $("img").eq(0).attr("src", randomImageSource);

    // Generar número aleatorio para el dado 2
    let randomNumber2 = Math.floor(Math.random() * 6) + 1;
    let randomDiceImage2 = "dice" + randomNumber2 + ".png";

    // Cambiar la imagen del dado 2 usando jQuery
    $("img").eq(1).attr("src", "/games/dice-game/images/" + randomDiceImage2);

    // Determinar el ganador y actualizar el título
    if (randomNumber1 > randomNumber2) {
        $("h1").html("🏆 ¡El Jugador 1 Gana! 🏆");
        player1Wins++;
        $("#score1").text(player1Wins);
    } else if (randomNumber1 < randomNumber2) {
        $("h1").html("🏆 ¡El Jugador 2 Gana! 🏆");
        player2Wins++;
        $("#score2").text(player2Wins);
    } else {
        $("h1").html("🤝 ¡Es un Empate! 🤝");
        ties++;
        $("#ties").text(ties);
    }

    // Guardar récord en localStorage (persistencia)
    localStorage.setItem('player1Wins', player1Wins);
    localStorage.setItem('player2Wins', player2Wins);
    localStorage.setItem('ties', ties);
}

// Función para cargar récord guardado
function loadScore() {
    player1Wins = parseInt(localStorage.getItem('player1Wins')) || 0;
    player2Wins = parseInt(localStorage.getItem('player2Wins')) || 0;
    ties = parseInt(localStorage.getItem('ties')) || 0;

    $("#score1").text(player1Wins);
    $("#score2").text(player2Wins);
    $("#ties").text(ties);
}

// Función para reiniciar el récord
function resetScore() {
    player1Wins = 0;
    player2Wins = 0;
    ties = 0;

    $("#score1").text(player1Wins);
    $("#score2").text(player2Wins);
    $("#ties").text(ties);

    // Limpiar localStorage
    localStorage.removeItem('player1Wins');
    localStorage.removeItem('player2Wins');
    localStorage.removeItem('ties');

    $("h1").html("🎲 Récord Reiniciado 🎲");
    
    // Volver al mensaje original después de 2 segundos
    setTimeout(function() {
        $("h1").html("Refresh Me");
    }, 2000);
}

// Ejecutar cuando el documento esté listo
$(document).ready(function() {
    // Cargar récord guardado al iniciar
    loadScore();
    
    // Lanzar dados automáticamente al cargar la página
    rollDice();
    
    // Event listener para el botón de refrescar
    $("#refreshBtn").click(function() {
        rollDice();
    });
    
    // Event listener para reiniciar récord
    $("#resetScore").click(function() {
        if (confirm("¿Estás seguro de que quieres reiniciar el récord?")) {
            resetScore();
        }
    });
    
    // Permitir lanzar dados con la barra espaciadora
    $(document).keypress(function(e) {
        if (e.which === 32) { // Código 32 = barra espaciadora
            e.preventDefault(); // Evitar scroll de página
            rollDice();
        }
    });
});