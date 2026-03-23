// ============================================================
//  TETRIS — script.js
// ============================================================

// --- CANVAS SETUP ---
const canvas  = document.getElementById("tetris");
const context = canvas.getContext("2d");
context.scale(20, 20);

const nextCanvas  = document.getElementById("next");
const nextContext = nextCanvas.getContext("2d");
nextContext.scale(20, 20);

const holdCanvas  = document.getElementById("hold");
const holdContext = holdCanvas ? holdCanvas.getContext("2d") : null;
if (holdContext) holdContext.scale(20, 20);

// --- CONSTANTS ---
const ARENA_WIDTH  = 12;
const ARENA_HEIGHT = 20;
const PIECES       = "TJLOISZ";


// --- DOM REFS ---
const scoreElement        = document.getElementById("score");
const levelElement        = document.getElementById("level");
const linesElement        = document.getElementById("lines");
const pauseOverlay        = document.getElementById("pauseOverlay");
const gameOverOverlay     = document.getElementById("gameOver");
const nameOverlay         = document.getElementById("nameOverlay");
const leaderboardOverlay  = document.getElementById("leaderboardOverlay");
const leaderboardList     = document.getElementById("leaderboardList");

// --- PLAYER NAME ---
let playerName = "";

// --- COLORS ---
const colors = [
    null,
    "#FF0D72", // 1 T
    "#0DC2FF", // 2 O
    "#0DFF72", // 3 L
    "#F538FF", // 4 J
    "#FF8E0D", // 5 I
    "#FFE138", // 6 S
    "#3877FF", // 7 Z
];

// --- ARENA & PLAYER ---
const arena = createMatrix(ARENA_WIDTH, ARENA_HEIGHT);

const player = {
    pos:         { x: 0, y: 0 },
    matrix:      null,
    currentType: null,
};

// --- GAME STATE ---
let score        = 0;
let level        = 1;
let linesCleared = 0;
let dropCounter  = 0;
let dropInterval = 1000;
let lastTime     = 0;
let paused       = false;
let gameOver     = false;
let canHold      = true;
let nextPiece     = null;
let nextPieceType = null;
let holdPiece     = null;
let holdPieceType = null;

// --- EFFECTS ---
let flashTimer     = 0;
let explosionTimer = 0;
let explosionRows  = [];

// --- HARD DROP ---
let hardDropping     = false;
let hardDropCounter  = 0;
let hardDropInterval = 16;
let hardDropScore    = 0;

// ============================================================
//  LEADERBOARD (localStorage)
// ============================================================

/**
 * Retrieves the leaderboard array from localStorage.
 * Returns an empty array if no data exists or if parsing fails.
 * @returns {{name: string, score: number}[]} Array of score entries
 */
function getLeaderboard() {
    try {
        return JSON.parse(localStorage.getItem("tetrisLeaderboard")) || [];
    } catch {
        return [];
    }
}

/**
 * Adds a new score entry to the leaderboard and saves it to localStorage.
 * Sorts all entries by score descending and keeps only the top 10.
 * @param {string} name - The player's name
 * @param {number} score - The player's final score
 */
function saveScore(name, score) {
    const board = getLeaderboard();
    board.push({ name, score });
    board.sort((a, b) => b.score - a.score);
    // Keep top 10 only
    const top10 = board.slice(0, 10);
    localStorage.setItem("tetrisLeaderboard", JSON.stringify(top10));
}

/**
 * Reads the leaderboard from localStorage and populates the leaderboard modal.
 * Displays a placeholder message if no scores have been saved yet.
 */
function renderLeaderboard() {
    const board = getLeaderboard();
    leaderboardList.innerHTML = "";

    if (board.length === 0) {
        leaderboardList.innerHTML = '<li class="lb-empty">No scores yet. Be the first!</li>';
        return;
    }

    board.forEach((entry, i) => {
        const li = document.createElement("li");
        li.innerHTML = `
            <span class="lb-rank">${i + 1}</span>
            <span class="lb-name">${entry.name}</span>
            <span class="lb-score">${entry.score.toLocaleString()}</span>
        `;
        leaderboardList.appendChild(li);
    });
}

// ============================================================
//  MATRIX HELPERS
// ============================================================
/**
 * Creates a 2D matrix filled with zeros.
 * Used to initialise the arena and piece preview canvases.
 * @param {number} w - Width of the matrix in cells
 * @param {number} h - Height of the matrix in cells
 * @returns {number[][]} A 2D array of zeros
 */
function createMatrix(w, h) {
    const m = [];
    while (h--) m.push(new Array(w).fill(0));
    return m;
}

/**
 * Returns the block matrix for a given Tetromino type.
 * Each number in the matrix maps to a colour in the colors array.
 * @param {string} type - Letter representing the piece (T, O, L, J, I, S, Z)
 * @returns {number[][]} 2D matrix defining the piece shape and colour index
 */
function createPiece(type) {
    switch (type) {
        case "T": return [[0,1,0],[1,1,1],[0,0,0]];
        case "O": return [[2,2],[2,2]];
        case "L": return [[0,3,0],[0,3,0],[0,3,3]];
        case "J": return [[0,4,0],[0,4,0],[4,4,0]];
        case "I": return [[0,5,0,0],[0,5,0,0],[0,5,0,0],[0,5,0,0]];
        case "S": return [[0,6,6],[6,6,0],[0,0,0]];
        case "Z": return [[7,7,0],[0,7,7],[0,0,0]];
    }
}

// ============================================================
//  COLLISION
// ============================================================

/**
 * Checks whether a player piece overlaps with the arena walls or existing blocks.
 * Iterates every cell of the piece matrix and tests its absolute position.
 * @param {number[][]} arena - The game board matrix
 * @param {{ matrix: number[][], pos: {x: number, y: number} }} p - The player object
 * @returns {boolean} True if a collision is detected
 */
function collide(arena, p) {
    const m = p.matrix;
    const o = p.pos;
    for (let y = 0; y < m.length; y++) {
        for (let x = 0; x < m[y].length; x++) {
            if (m[y][x] !== 0) {
                const ny = y + o.y;
                const nx = x + o.x;
                if (ny < 0 || ny >= arena.length)    return true;
                if (nx < 0 || nx >= arena[0].length) return true;
                if (arena[ny][nx] !== 0)             return true;
            }
        }
    }
    return false;
}

// ============================================================
//  DRAW
// ============================================================
/**
 * Draws a single 1x1 block on a given canvas context.
 * Applies a subtle dark border to give blocks a tiled appearance.
 * @param {CanvasRenderingContext2D} ctx - The canvas context to draw on
 * @param {number} x - Horizontal grid position
 * @param {number} y - Vertical grid position
 * @param {number} colorIdx - Index into the colors array
 */
function drawBlock(ctx, x, y, colorIdx) {
    ctx.fillStyle = colors[colorIdx];
    ctx.fillRect(x, y, 1, 1);
    ctx.strokeStyle = "rgba(0,0,0,0.4)";
    ctx.lineWidth = 0.05;
    ctx.strokeRect(x, y, 1, 1);
}
/**
 * Draws every non-zero cell of a matrix onto the main game canvas.
 * Used to render both the arena and the active player piece.
 * @param {number[][]} matrix - The matrix to draw
 * @param {{x: number, y: number}} offset - Grid offset to position the matrix
 */
function drawMatrix(matrix, offset) {
    matrix.forEach((row, y) => {
        row.forEach((val, x) => {
            if (val !== 0) drawBlock(context, x + offset.x, y + offset.y, val);
        });
    });
}

/**
 * Centres and draws a piece matrix inside a small preview canvas.
 * Used for the Next and Hold piece displays on the side panels.
 * @param {number[][]|null} matrix - The piece matrix to draw, or null to clear
 * @param {CanvasRenderingContext2D} ctx - The preview canvas context
 * @param {HTMLCanvasElement} cvs - The preview canvas element
 */
function drawPieceInCanvas(matrix, ctx, cvs) {
    ctx.clearRect(0, 0, cvs.width, cvs.height);
    if (!matrix) return;
    const cols    = matrix[0].length;
    const rows    = matrix.length;
    const offsetX = Math.floor((4 - cols) / 2);
    const offsetY = Math.floor((4 - rows) / 2);
    matrix.forEach((row, y) => {
        row.forEach((val, x) => {
            if (val !== 0) drawBlock(ctx, x + offsetX, y + offsetY, val);
        });
    });
}

/**
 * Draws a semi-transparent ghost piece showing where the active piece will land.
 * Calculates the lowest valid Y position by stepping down until collision.
 */
function drawGhost() {
    if (!player.matrix) return;
    let ghostY = player.pos.y;
    while (!collide(arena, { matrix: player.matrix, pos: { x: player.pos.x, y: ghostY + 1 } })) {
        ghostY++;
    }
    if (ghostY === player.pos.y) return;
    player.matrix.forEach((row, y) => {
        row.forEach((val, x) => {
            if (val !== 0) {
                context.fillStyle   = "rgba(0,255,255,0.15)";
                context.strokeStyle = "rgba(255,255,255,0.25)";
                context.lineWidth   = 0.05;
                context.fillRect(x + player.pos.x, y + ghostY, 1, 1);
                context.strokeRect(x + player.pos.x, y + ghostY, 1, 1);
            }
        });
    });
}

/**
 * Clears and redraws the entire game canvas each frame.
 * Renders the background grid, ghost piece, arena, active piece,
 * and any active explosion effects.
 */
function draw() {
    context.fillStyle = "#000";
    context.fillRect(0, 0, canvas.width, canvas.height);

    context.strokeStyle = "rgba(255,255,255,0.04)";
    context.lineWidth   = 0.05;
    for (let x = 0; x <= 12; x++) { context.beginPath(); context.moveTo(x,0); context.lineTo(x,20); context.stroke(); }
    for (let y = 0; y <= 20; y++) { context.beginPath(); context.moveTo(0,y); context.lineTo(12,y); context.stroke(); }

    drawGhost();
    drawMatrix(arena,         { x: 0, y: 0 });
    drawMatrix(player.matrix, player.pos);

    if (explosionTimer > 0) {
        explodeRows(explosionRows);
        explosionTimer--;
    }
}

// ============================================================
//  GAME LOGIC
// ============================================================

/**
 * Locks the active player piece into the arena permanently.
 * Called when a piece can no longer move downward.
 * @param {number[][]} arena - The game board matrix
 * @param {{ matrix: number[][], pos: {x: number, y: number} }} player - The player object
 */
function merge(arena, player) {
    player.matrix.forEach((row, y) => {
        row.forEach((val, x) => {
            if (val !== 0) arena[y + player.pos.y][x + player.pos.x] = val;
        });
    });
}

const lineScores = [0, 40, 100, 300, 1200];

/**
 * Scans the arena for completed rows and clears them.
 * Adds score based on how many lines were cleared simultaneously,
 * then increases the level and drop speed every 5 lines.
 */
function arenaSweep() {
    let rowsToClear = [];

    outer: for (let y = arena.length - 1; y >= 0; y--) {
        for (let x = 0; x < arena[y].length; x++) {
            if (arena[y][x] === 0) continue outer;
        }
        rowsToClear.push(y);
    }

    const cleared = rowsToClear.length;
    if (cleared === 0) return;

    flashTimer     = 5;
    explosionRows  = [...rowsToClear];
    explosionTimer = 20;

    rowsToClear.sort((a, b) => b - a);
    rowsToClear.forEach(y => {
        arena.splice(y, 1);
        arena.unshift(new Array(ARENA_WIDTH).fill(0));
    });

    score        += (lineScores[cleared] || 0) * level;
    linesCleared += cleared;

    const newLevel = Math.floor(linesCleared / 5) + 1;
    if (newLevel > level) {
        level        = newLevel;
        dropInterval = Math.max(100, 1000 - (level - 1) * 80);
    }

    scoreElement.innerText = score;
    if (levelElement) levelElement.innerText = level;
    if (linesElement) linesElement.innerText = linesCleared;
}

/**
 * Renders a short particle burst animation on cleared rows.
 * Draws small random coloured rectangles across each cleared row.
 * @param {number[]} rows - Array of row indices to animate
 */
function explodeRows(rows) {
    rows.forEach(row => {
        for (let x = 0; x < arena[0].length; x++) {
            for (let i = 0; i < 5; i++) {
                const px = x + Math.random();
                const py = row + Math.random();
                context.fillStyle = `hsl(${Math.random() * 360},100%,60%)`;
                context.fillRect(px, py, 0.3, 0.3);
            }
        }
    });
}

/**
 * Rotates a square matrix 90 degrees clockwise in place.
 * First transposes the matrix, then reverses each row.
 * @param {number[][]} matrix - The matrix to rotate
 */
function rotate(matrix) {
    for (let y = 0; y < matrix.length; y++)
        for (let x = 0; x < y; x++)
            [matrix[x][y], matrix[y][x]] = [matrix[y][x], matrix[x][y]];
    matrix.forEach(row => row.reverse());
}

// ============================================================
//  PLAYER ACTIONS
// ============================================================

/**
 * Moves the active piece down by one cell.
 * If a collision is detected after moving, the piece is locked into
 * the arena, the board is swept, and the next piece is spawned.
 */
function playerDrop() {
    player.pos.y++;
    if (collide(arena, player)) {
        player.pos.y--;
        merge(arena, player);
        arenaSweep();
        canHold = true;
        playerReset();
    }
    dropCounter = 0;
}

/**
 * Moves the active piece left or right by one cell.
 * Reverts the move if it results in a collision.
 * @param {number} dir - Direction to move: -1 for left, 1 for right
 */
function playerMove(dir) {
    player.pos.x += dir;
    if (collide(arena, player)) player.pos.x -= dir;
}

/**
 * Rotates the active piece clockwise with wall kick correction.
 * If rotation causes a collision, the piece is nudged left or right
 * to find a valid position. Reverts fully if no valid position exists.
 */
function playerRotate() {
    const origX = player.pos.x;
    rotate(player.matrix);
    let kick = 1;
    while (collide(arena, player)) {
        player.pos.x += kick;
        kick = -(kick + (kick > 0 ? 1 : -1));
        if (Math.abs(kick) > player.matrix[0].length + 1) {
            rotate(player.matrix);
            rotate(player.matrix);
            rotate(player.matrix);
            player.pos.x = origX;
            return;
        }
    }
}

/**
 * Swaps the active piece with the held piece, or holds it if none exists.
 * Can only be used once per piece drop — canHold is reset on each lock.
 * Spawns the next piece from the queue if the hold slot was empty.
 */
function playerHold() {
    if (!canHold || !player.matrix) return;
    canHold = false;

    if (!holdPiece) {
        holdPieceType = player.currentType;
        holdPiece     = createPiece(holdPieceType);

        player.matrix      = nextPiece;
        player.currentType = nextPieceType;

        nextPieceType = PIECES[Math.floor(Math.random() * PIECES.length)];
        nextPiece     = createPiece(nextPieceType);
        drawPieceInCanvas(nextPiece, nextContext, nextCanvas);

        player.pos.y = 0;
        player.pos.x = (arena[0].length / 2 | 0) - (player.matrix[0].length / 2 | 0);

        if (holdContext) drawPieceInCanvas(holdPiece, holdContext, holdCanvas);
        if (collide(arena, player)) triggerGameOver();

    } else {
        const tmpType  = holdPieceType;
        const tmpPiece = holdPiece;

        holdPieceType  = player.currentType;
        holdPiece      = createPiece(holdPieceType);

        player.matrix      = tmpPiece;
        player.currentType = tmpType;
        player.pos.y       = 0;
        player.pos.x       = (arena[0].length / 2 | 0) - (player.matrix[0].length / 2 | 0);

        if (holdContext) drawPieceInCanvas(holdPiece, holdContext, holdCanvas);
        if (collide(arena, player)) triggerGameOver();
    }
}

/**
 * Spawns the next piece from the queue as the active player piece.
 * Generates a new random piece for the Next preview.
 * Triggers game over immediately if the spawned piece collides on entry.
 */
function playerReset() {
    if (nextPiece === null) {
        nextPieceType = PIECES[Math.floor(Math.random() * PIECES.length)];
        nextPiece     = createPiece(nextPieceType);
    }

    player.matrix      = nextPiece;
    player.currentType = nextPieceType;

    nextPieceType = PIECES[Math.floor(Math.random() * PIECES.length)];
    nextPiece     = createPiece(nextPieceType);
    drawPieceInCanvas(nextPiece, nextContext, nextCanvas);

    player.pos.y = 0;
    player.pos.x = (arena[0].length / 2 | 0) - (player.matrix[0].length / 2 | 0);

    if (collide(arena, player)) triggerGameOver();
}

/**
 * Ends the game, saves the player's score to the leaderboard,
 * and displays the Game Over overlay with their name and final score.
 */
function triggerGameOver() {
    gameOver = true;
    paused   = true;

    // Auto-save score
    saveScore(playerName, score);

    // Show name and score on game over screen
    document.getElementById("gameOverName").innerText = playerName;
    document.getElementById("gameOverScore").innerText = "Score: " + score.toLocaleString();

    pauseOverlay.style.display    = "none";
    gameOverOverlay.style.display = "block";
}

// ============================================================
//  GAME LOOP
// ============================================================

/**
 * The main game loop, called every frame via requestAnimationFrame.
 * Handles the drop timer, hard drop movement, and triggers redraws.
 * Does nothing except track time when the game is paused.
 * @param {number} time - Timestamp provided by requestAnimationFrame
 */
function update(time = 0) {
    if (!paused) {
        const delta = time - lastTime;
        lastTime    = time;

        if (hardDropping) {
            hardDropCounter += delta;
            if (hardDropCounter >= hardDropInterval) {
                hardDropCounter = 0;
                player.pos.y++;
                hardDropScore += 2;
                if (collide(arena, player)) {
                    player.pos.y--;
                    score += hardDropScore;
                    scoreElement.innerText = score;
                    hardDropping  = false;
                    hardDropScore = 0;
                    merge(arena, player);
                    arenaSweep();
                    canHold = true;
                    playerReset();
                    dropCounter = 0;
                }
            }
        } else {
            dropCounter += delta;
            if (dropCounter > dropInterval) playerDrop();
        }

        draw();
    } else {
        lastTime = time;
    }
    requestAnimationFrame(update);
}

// ============================================================
//  INPUT
// ============================================================

document.addEventListener("keydown", e => {
    if (gameOver) return;

    if ([32, 37, 38, 39, 40].includes(e.keyCode)) e.preventDefault();

    switch (e.keyCode) {
        case 37: playerMove(-1); break;
        case 39: playerMove(1);  break;
        case 38: playerRotate(); break;
        case 81: playerRotate(); break;
        case 87: playerRotate(); break;

        case 40:
            playerDrop();
            score += 1;
            scoreElement.innerText = score;
            break;

        case 32:
            if (!hardDropping) {
                hardDropping    = true;
                hardDropCounter = 0;
                hardDropScore   = 0;
            }
            break;

        case 67: playerHold(); break;

        case 80:
            paused = !paused;
            pauseOverlay.style.display = paused ? "block" : "none";
            document.getElementById("pauseBtn").innerText = paused ? "RESUME" : "PAUSE";
            break;
    }
});

// ============================================================
//  BUTTONS
// ============================================================

// NAME POPUP — start game
document.getElementById("startBtn").onclick = () => {
    const name = document.getElementById("playerName").value.trim();
    if (!name) {
        document.getElementById("playerName").style.borderColor = "red";
        return;
    }
    playerName = name;
    nameOverlay.style.display = "none";
    startGame();
};

// Allow Enter key in name input
document.getElementById("playerName").addEventListener("keydown", e => {
    if (e.key === "Enter") document.getElementById("startBtn").click();
});

// RESTART button (inside cabinet)
document.getElementById("restartBtn").onclick = () => {
    startGame();
};

// PAUSE button
document.getElementById("pauseBtn").onclick = () => {
    if (gameOver) return;
    paused = !paused;
    pauseOverlay.style.display = paused ? "block" : "none";
    document.getElementById("pauseBtn").innerText = paused ? "RESUME" : "PAUSE";
};

// LEADERBOARD button — open popup
document.getElementById("leaderboardBtn").onclick = () => {
    renderLeaderboard();
    leaderboardOverlay.classList.add("visible");
};

// CLOSE LEADERBOARD button
document.getElementById("closeLeaderboardBtn").onclick = () => {
    leaderboardOverlay.classList.remove("visible");
};

// Click backdrop to close leaderboard
leaderboardOverlay.addEventListener("click", e => {
    if (e.target === leaderboardOverlay) {
        leaderboardOverlay.classList.remove("visible");
    }
});

// ============================================================
//  START GAME (resets everything and begins)
// ============================================================

/**
 * Resets all game state variables and starts a fresh game.
 * Called on first play via the name popup, and on every subsequent restart.
 * Clears the arena, resets the UI, and spawns the first piece.
 */
function startGame() {
    score           = 0;
    level           = 1;
    linesCleared    = 0;
    dropInterval    = 1000;
    dropCounter     = 0;
    paused          = false;
    gameOver        = false;
    canHold         = true;
    nextPiece       = null;
    nextPieceType   = null;
    holdPiece       = null;
    holdPieceType   = null;
    flashTimer      = 0;
    explosionTimer  = 0;
    explosionRows   = [];
    hardDropping    = false;
    hardDropCounter = 0;
    hardDropScore   = 0;

    scoreElement.innerText = 0;
    if (levelElement) levelElement.innerText = 1;
    if (linesElement) linesElement.innerText = 0;

    gameOverOverlay.style.display = "none";
    pauseOverlay.style.display    = "none";
    document.getElementById("pauseBtn").innerText = "PAUSE";

    arena.forEach(row => row.fill(0));
    if (holdContext) holdContext.clearRect(0, 0, holdCanvas.width, holdCanvas.height);

    playerReset();
}

// ============================================================
//  INIT — show name popup, start loop
// ============================================================
playerReset();
update();