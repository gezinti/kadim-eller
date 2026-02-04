/**
 * Kadim Eller - Living Grid Engine V2
 * Uses EXPLICIT GRID POSITIONING to allow seamless Morphing/Merging/Splitting.
 */

const CONFIG = {
    // Grid settings will be calculated based on screen size
    baseSize: 150, // aim for 150px base unit
    transitionDuration: 2000,
    interval: 3000
};

// --- DATA LAYER ---
class GalleryRepository {
    constructor() {
        this.pool = [];
        this.loadingPromise = null;
        // Hardcoded list for "Double Click" usage (file:// protocol blocks fetch)
        // Hardcoded list for "Double Click" usage (file:// protocol blocks fetch)
        this.fallbackList = [
            // Squares (20)
            ...Array.from({ length: 20 }, (_, i) => `assets/gallery_images/square_${i + 1}.jpg`),
            // Tall (20)
            ...Array.from({ length: 20 }, (_, i) => `assets/gallery_images/tall_${i + 1}.jpg`),
            // Wide (20)
            ...Array.from({ length: 20 }, (_, i) => `assets/gallery_images/wide_${i + 1}.jpg`)
        ];
    }

    async load() {
        if (this.loadingPromise) return this.loadingPromise;
        this.loadingPromise = this._fetchAndAnalyze();
        return this.loadingPromise;
    }

    async _fetchAndAnalyze() {
        let rawData = [];
        let source = "Network";

        // 1. Try PHP (Best for Production)
        try {
            const r1 = await fetch('api/gallery_data.php');
            if (r1.ok) {
                const json = await r1.json();
                if (Array.isArray(json) && json.length > 0) rawData = json;
            }
        } catch (e) { /* PHP failed or not available */ }

        // 2. Try Local JSON (Alternative)
        if (rawData.length === 0) {
            try {
                const r2 = await fetch('api/mock_gallery.json');
                if (r2.ok) rawData = await r2.json();
            } catch (e) { /* JSON fetch failed */ }
        }

        // 3. Ultimate Fallback
        if (rawData.length === 0) {
            console.warn("Fetch failed (CORS/File Protocol). Using Hardcoded Fallback.");
            rawData = this.fallbackList;
            source = "Hardcoded";
        }

        console.log(`Loaded ${rawData.length} items from ${source}`);

        // Process Data (Mixed: Strings or Objects)
        const promises = rawData.map(item => {
            if (typeof item === 'string') {
                // Legacy path string -> Need to analyze client-side
                return this._analyze(item);
            } else if (typeof item === 'object' && item.src && item.type) {
                // Rich object from PHP -> Use directly (No download needed!)
                return Promise.resolve(item);
            } else {
                return Promise.resolve(null);
            }
        });

        const results = await Promise.all(promises);
        this.pool = results.filter(i => i !== null);
    }

    _analyze(src) {
        return new Promise(resolve => {
            const img = new Image();
            img.src = src;
            img.onload = () => {
                const r = img.naturalWidth / img.naturalHeight;
                let type = 'square';
                if (r > 1.25) type = 'wide';
                if (r < 0.8) type = 'tall';
                resolve({ src, type });
            };
            img.onerror = () => resolve(null);
        });
    }

    /**
     * Get a random image, optionally filtering by type and checking against an exclusion list.
     * @param {string|null} typePreference - 'square', 'wide', 'tall' or null
     * @param {string[]} excludeSrcList - Array of image URLs to avoid
     * @returns {object} { src, type }
     */
    getRandom(typePreference = null, excludeSrcList = []) {
        // 1. Filter by Type
        let candidates = this.pool;
        if (typePreference) {
            candidates = this.pool.filter(i => i.type === typePreference);
            // Fallback: If no match for type, use ALL (don't break layout if possible, but better than empty)
            // Actually, if we need 'wide' but have none, we might get stretched. 
            // Better to stick to type if possible.
            if (candidates.length === 0) candidates = this.pool; // Desperate fallback
        }

        // 2. Filter by Exclusions (Uniqueness Check)
        const uniqueCandidates = candidates.filter(i => !excludeSrcList.includes(i.src));

        if (uniqueCandidates.length > 0) {
            return uniqueCandidates[Math.floor(Math.random() * uniqueCandidates.length)];
        }

        // 3. Fallback if exhausted unique images
        console.warn("Unique images exhausted! Reusing existing image.");
        // Try to pick one that is NOT the same as the exclusions if possible (unlikely if exhausted)
        // Just pick random from candidates
        return candidates[Math.floor(Math.random() * candidates.length)];
    }

    // Check if we have enough spare images of a certain type
    hasSpares(typePreference, currentUsedCount, totalNeeded) {
        // This is complex because 'currentUsedCount' is global, but we only care about specific type logic?
        // Let's simplify: return true if (Total Matching Type - Currently Used Matching Type) >= totalNeeded
        // But for mixed grid, we pass the full exclusion list.

        // Simpler: Just count available unique candidates
        const candidates = typePreference ? this.pool.filter(i => i.type === typePreference) : this.pool;
        return candidates.length > 0;
    }
}

// --- MORPHING GRID ENGINE ---
class GridManager {
    constructor(container) {
        this.container = container;
        this.repo = new GalleryRepository();
        this.cols = 6;
        this.rows = 4;
        this.cells = []; // Array of Cell Objects
        this.gridState = []; // 2D Array [row][col] -> CellID or Null
    }

    async init() {
        await this.repo.load();
        this.calculateDimensions();
        this.buildInitialState();
        this.startLoop();
    }

    calculateDimensions() {
        const w = window.innerWidth;
        const h = window.innerHeight;

        // Mobile 2 cols, Desktop dynamic
        // Ensure at least 3 columns on tablet/desktop for variety
        this.cols = w < 768 ? 2 : Math.max(3, Math.ceil(w / CONFIG.baseSize));
        this.rows = Math.ceil(h / (w / this.cols));

        this.container.style.gridTemplateColumns = `repeat(${this.cols}, 1fr)`;
        this.container.style.gridTemplateRows = `repeat(${this.rows}, 1fr)`;

        console.log(`Grid Initialized: ${this.cols} x ${this.rows}`);
    }

    getUsedImages() {
        return this.cells.map(c => c.src).filter(src => src);
    }

    buildInitialState() {
        this.gridState = Array(this.rows).fill(null).map(() => Array(this.cols).fill(null));
        this.cells = [];
        this.container.innerHTML = '';

        // Smart Tiling Algorithm
        for (let r = 0; r < this.rows; r++) {
            for (let c = 0; c < this.cols; c++) {
                if (this.gridState[r][c]) continue; // Already occupied by a big neighbor

                // Random decision for variety
                const rand = Math.random();
                let placed = false;

                // 15% Chance for BIG (2x2)
                if (!placed && rand > 0.85) {
                    if (this.canFit(r, c, 2, 2)) {
                        this.createCell(r, c, 2, 2);
                        placed = true;
                    }
                }

                // 25% Chance for WIDE (2x1)
                if (!placed && rand > 0.60) {
                    if (this.canFit(r, c, 2, 1)) {
                        this.createCell(r, c, 2, 1);
                        placed = true;
                    }
                }

                // 25% Chance for TALL (1x2)
                if (!placed && rand > 0.35) {
                    if (this.canFit(r, c, 1, 2)) {
                        this.createCell(r, c, 1, 2);
                        placed = true;
                    }
                }

                // Fallback: 1x1
                if (!placed) {
                    this.createCell(r, c, 1, 1);
                }
            }
        }
    }

    canFit(r, c, w, h) {
        // Boundary Check
        if (r + h > this.rows) return false;
        if (c + w > this.cols) return false;

        // Occupancy Check
        for (let i = 0; i < h; i++) {
            for (let j = 0; j < w; j++) {
                if (this.gridState[r + i][c + j]) return false;
            }
        }
        return true;
    }

    createCell(row, col, spanH, spanV) {
        const cellId = `cell_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        const el = document.createElement('div');
        el.className = 'grid-cell';
        el.style.gridArea = `${row + 1} / ${col + 1} / span ${spanV} / span ${spanH}`;
        el.id = cellId;

        // Determine type needed
        const typeNeeded = spanH > spanV ? 'wide' : (spanV > spanH ? 'tall' : 'square');
        // Get Unique Image
        const imgData = this.repo.getRandom(typeNeeded, this.getUsedImages());

        // Store src on the DOM element for easy debugging if needed, 
        // but mainly we store it in the cellObj.
        el.style.backgroundImage = `url('${imgData.src}')`;

        this.container.appendChild(el);

        // Update State
        const cellObj = {
            id: cellId,
            r: row,
            c: col,
            w: spanH,
            h: spanV,
            el,
            src: imgData.src, // Track the Source!
            locked: false
        };
        this.cells.push(cellObj);

        // Mark grid locations
        for (let i = 0; i < spanV; i++) {
            for (let j = 0; j < spanH; j++) {
                this.gridState[row + i][col + j] = cellObj;
            }
        }
    }

    getCellAt(r, c) {
        if (r >= this.rows || c >= this.cols || r < 0 || c < 0) return null;
        return this.gridState[r][c];
    }

    startLoop() {
        setInterval(() => this.evolve(), CONFIG.interval);
    }

    evolve() {
        // 1. Pick a random cell
        const candidate = this.cells[Math.floor(Math.random() * this.cells.length)];
        if (!candidate || candidate.locked) return;

        // 2. Decide: SPLIT or MERGE
        const isBig = candidate.w > 1 || candidate.h > 1;

        if (isBig) {
            this.attemptSplit(candidate);
        } else {
            this.attemptMerge(candidate);
        }
    }

    async attemptSplit(cell) {
        // PRE-CHECK: Do we have enough unique images to fill the split?
        // Using "1x1" (square) logic for splits as per original code
        const needed = (cell.w * cell.h) - 1; // We have 1, we need (Area) - 1 more. 
        // (Actually we need Area new ones, since we remove the old one).

        // Check uniqueness for 'square' (since splits usually become 1x1 squares)
        // We need to simulate: if we remove 'cell.src', do we have 'Area' unique squares available?

        const currentUsed = this.getUsedImages();
        const availableSquares = this.repo.pool.filter(i => i.type === 'square' && !currentUsed.includes(i.src));
        // Add back the current one if it was square? 
        // Simplification: Just checked if we have 'Area' *spare* image.

        if (availableSquares.length < (cell.w * cell.h)) {
            // Not enough unique images to safely split without risk of duplication.
            // console.log("Skipping split: Not enough unique images.");
            return;
        }

        // Logic Proceed
        cell.locked = true;
        await this.fadeOut(cell.el);
        this.removeCell(cell);

        // Re-fill the area with 1x1s
        for (let i = 0; i < cell.h; i++) {
            for (let j = 0; j < cell.w; j++) {
                this.createCell(cell.r + i, cell.c + j, 1, 1);
            }
        }
    }

    async attemptMerge(cell) {
        cell.locked = true;

        const tryHorizontal = Math.random() > 0.5;

        if (tryHorizontal) {
            const neighbor = this.getCellAt(cell.r, cell.c + cell.w);
            if (neighbor && neighbor !== cell && !neighbor.locked && neighbor.h === cell.h && neighbor.r === cell.r) {
                this.executeMerge(cell, neighbor, 'horizontal');
                return;
            }
        }

        const neighbor = this.getCellAt(cell.r + cell.h, cell.c);
        if (neighbor && neighbor !== cell && !neighbor.locked && neighbor.w === cell.w && neighbor.c === cell.c) {
            this.executeMerge(cell, neighbor, 'vertical');
            return;
        }

        // Fallback: Swap Image (Refresh)
        // Ensure new image is unique
        await this.fadeOut(cell.el);

        // Pick new image
        let type = 'square'; // default
        if (cell.w > cell.h) type = 'wide';
        if (cell.h > cell.w) type = 'tall';

        const nextImgData = this.repo.getRandom(type, this.getUsedImages());

        cell.el.style.backgroundImage = `url('${nextImgData.src}')`;
        cell.src = nextImgData.src; // Update state

        await this.fadeIn(cell.el);
        cell.locked = false;
    }

    async executeMerge(c1, c2, dir) {
        c2.locked = true;

        await Promise.all([this.fadeOut(c1.el), this.fadeOut(c2.el)]);

        const newR = c1.r;
        const newC = c1.c;
        const newW = dir === 'horizontal' ? c1.w + c2.w : c1.w;
        const newH = dir === 'vertical' ? c1.h + c2.h : c1.h;

        this.removeCell(c1);
        this.removeCell(c2);

        this.createCell(newR, newC, newW, newH);
    }

    removeCell(cell) {
        if (cell.el.parentNode) cell.el.parentNode.removeChild(cell.el);
        this.cells = this.cells.filter(c => c !== cell);
        for (let i = 0; i < cell.h; i++) {
            for (let j = 0; j < cell.w; j++) {
                if (this.gridState[cell.r + i][cell.c + j] === cell) {
                    this.gridState[cell.r + i][cell.c + j] = null;
                }
            }
        }
    }

    fadeOut(el) {
        return new Promise(r => {
            el.style.opacity = '0';
            setTimeout(r, CONFIG.transitionDuration / 2);
        });
    }

    fadeIn(el) {
        return new Promise(r => {
            el.style.opacity = '1';
            setTimeout(r, CONFIG.transitionDuration / 2);
        });
    }
}

// Init
// Init
document.addEventListener('DOMContentLoaded', async () => {
    const container = document.getElementById('mosaic-container');
    const preloader = document.getElementById('preloader');

    const grid = new GridManager(container);

    // Initialize Grid (Waits for Data)
    await grid.init();

    // Hide Preloader smoothly
    if (preloader) {
        // Small buffer to ensure user sees the logo pulse at least once or ensures DOM is painted
        setTimeout(() => {
            preloader.classList.add('hidden');
            // Optional: Remove from DOM after transition
            setTimeout(() => {
                if (preloader.parentNode) preloader.parentNode.removeChild(preloader);
            }, 1000);
        }, 800);
    }
});
