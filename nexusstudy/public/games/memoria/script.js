// ==================================================
// 🎮 JUEGO DE MEMORIA - EXAMEN DE JAVASCRIPT INTERMEDIO
// Tarea: implementar toda la lógica del juego aquí.
// ¡No se debe modificar el HTML ni el CSS! Solo este archivo.
// ==================================================

// Variables globales sugeridas (se pueden cambiar nombres si se prefiere)
let cards = [];      // Array con los emojis (8 pares = 16 elementos)
let selectedCards = [];  // Almacena las 2 cartas seleccionadas actualmente
let attempts = 0;     // Contador de intentos
let matchedPairs = 0;   // Pares encontrados (meta: 8)

// Emojis para las cartas (8 tipos, duplicados = 16 cartas)
const emojis = ['🐱', '🐶', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼'];

// ==================================================
// 🧠 FUNCIONES QUE SE DEBEN IMPLEMENTAR:
// ==================================================

/**
 * Inicializa el juego: mezcla cartas, crea el tablero, asigna eventos.
 */
function initGame() {
    
    cards = [...emojis, ...emojis];
    
    cards = shuffle(cards);
    
    const gameBoard = document.getElementById('game-board');
    gameBoard.innerHTML = '';
    
    // Crear 16 elementos div.card, asignar el emoji oculto como dato y agregar al DOM
    for (let i = 0; i < 16; i++) {
        const card = document.createElement('div');
        card.className = 'card';
        card.dataset.emoji = cards[i];
        card.textContent = '❓';
        
        // Asignar evento click a cada carta
        card.addEventListener('click', flipCard);
        
        gameBoard.appendChild(card);
    }
    
    // Resetear contadores y estados
    attempts = 0;
    matchedPairs = 0;
    selectedCards = [];
    document.getElementById('attempts').textContent = `Intentos: ${attempts}`;
    document.getElementById('message').textContent = '';
}

/**
 * Mezcla un array aleatoriamente 
 * @param {Array} array - Array a mezclar
 * @returns {Array} - Array mezclado
 */
function shuffle(array) {
    // algoritmo de shuffle aquí
   
    const newArray = [...array];
    for (let i = newArray.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [newArray[i], newArray[j]] = [newArray[j], newArray[i]];
    }
    return newArray;
}

/**
 * Maneja el clic en una carta
 * @param {Event} event - Evento de clic
 */
function flipCard(event) {
    const card = event.target;
    
    // Si ya está volteada o matcheada, salir
    if (card.classList.contains('flipped') || card.classList.contains('matched')) {
        return;
    }
    
    // Si se selecciona una tercera carta mientras las dos anteriores aún están visibles, ignorar
    if (selectedCards.length >= 2) {
        return;
    }
    
    // Mostrar el emoji 
    card.textContent = card.dataset.emoji;
    card.classList.add('flipped');
    

    selectedCards.push(card);
    
    // Incrementar intentos y actualizar contador en pantalla
    attempts++;
    document.getElementById('attempts').textContent = `Intentos: ${attempts}`;
    
    // Si hay 2 cartas seleccionadas, compararlas
    if (selectedCards.length === 2) {
        const [card1, card2] = selectedCards;
        
        // Comparar los emojis de ambas cartas
        if (card1.dataset.emoji === card2.dataset.emoji) {
            // Si coinciden → marcar como matched, incrementar matchedPairs
            card1.classList.add('matched');
            card2.classList.add('matched');
            card1.classList.remove('flipped');
            card2.classList.remove('flipped');
            matchedPairs++;
            
            // Limpiar selectedCards
            selectedCards = [];
            
            // Verificar victoria
            checkWin();
        } else {
            
            hideCards(card1, card2);
            
            // NO limpiar selectedCards aquí - se limpia en hideCards después del delay
        }
    }
}

/**
 * Oculta dos cartas no coincidentes después de 1 segundo
 * @param {HTMLElement} card1 
 * @param {HTMLElement} card2 
 */
function hideCards(card1, card2) {
    
    setTimeout(() => {
        card1.classList.remove('flipped');
        card2.classList.remove('flipped');
        card1.textContent = '❓';
        card2.textContent = '❓';
        
        
        selectedCards = [];
    }, 1000);
}

/**
 * Verifica si el jugador ganó (8 pares encontrados)
 */
function checkWin() {
    if (matchedPairs === 8) {
        
        document.getElementById('message').textContent = `¡Ha ganado en ${attempts} intentos! 🎉`;
    }
}

/**
 * Reinicia el juego con el boton
 */
function restartGame() {
    
    initGame();
}

// Inicialización al cargar la página
document.addEventListener('DOMContentLoaded', () => {
    initGame();
    document.getElementById('restart').addEventListener('click', restartGame);
});