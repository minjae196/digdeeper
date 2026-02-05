const API_BASE = '/api/playlist';

// Global username variable
let currentUser = null;

// Simple hash function for password (NOT cryptographically secure, but sufficient for friends-only app)
async function simpleHash(text) {
    const encoder = new TextEncoder();
    const data = encoder.encode(text);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

document.addEventListener('DOMContentLoaded', () => {
    // ===== LOGIN/SIGNUP SYSTEM =====
    const loginModal = document.getElementById('loginModal');
    const usernameInput = document.getElementById('usernameInput');
    const passwordInput = document.getElementById('passwordInput');
    const submitLogin = document.getElementById('submitLogin');
    const usernameText = document.getElementById('usernameText');
    const logoutBtn = document.getElementById('logoutBtn');
    const userDisplay = document.getElementById('userDisplay');

    // Get accounts from localStorage
    function getAccounts() {
        const stored = localStorage.getItem('musicDiggingAccounts');
        return stored ? JSON.parse(stored) : {};
    }

    // Save accounts to localStorage
    function saveAccounts(accounts) {
        localStorage.setItem('musicDiggingAccounts', JSON.stringify(accounts));
    }

    // Check if user is logged in
    function checkLogin() {
        const currentSession = localStorage.getItem('musicDiggingSession');
        if (currentSession) {
            const session = JSON.parse(currentSession);
            currentUser = session.username;
            usernameText.textContent = currentUser;
            userDisplay.style.display = 'flex';
            loginModal.style.display = 'none';
            return true;
        } else {
            userDisplay.style.display = 'none';
            loginModal.style.display = 'flex';
            return false;
        }
    }

    // Login/Signup
    if (submitLogin) {
        submitLogin.addEventListener('click', async () => {
            const username = usernameInput.value.trim();
            const password = passwordInput.value.trim();

            if (!username || !password) {
                alert('Please enter both username and password!');
                return;
            }

            const accounts = getAccounts();
            const passwordHash = await simpleHash(password);

            if (accounts[username]) {
                // Existing user - verify password
                if (accounts[username] === passwordHash) {
                    // Login successful
                    localStorage.setItem('musicDiggingSession', JSON.stringify({ username }));
                    currentUser = username;
                    checkLogin();
                } else {
                    alert('❌ Incorrect password! Please try again.');
                }
            } else {
                // New user - create account
                accounts[username] = passwordHash;
                saveAccounts(accounts);
                localStorage.setItem('musicDiggingSession', JSON.stringify({ username }));
                currentUser = username;
                alert(`✅ Welcome ${username}! Your account has been created.`);
                checkLogin();
            }
        });

        // Allow Enter key
        passwordInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') submitLogin.click();
        });
        usernameInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') passwordInput.focus();
        });
    }

    // Logout
    if (logoutBtn) {
        logoutBtn.addEventListener('click', () => {
            if (confirm('Are you sure you want to logout?')) {
                localStorage.removeItem('musicDiggingSession');
                currentUser = null;
                location.reload();
            }
        });
    }

    // Initialize login check
    checkLogin();

    // ===== EXISTING CODE =====
    const analyzeBtn = document.getElementById('analyzeBtn');
    const urlInput = document.getElementById('playlistUrl');
    const loader = document.getElementById('loader');
    const resultsSection = document.getElementById('results');
    const tagsContainer = document.getElementById('tags');
    const recGrid = document.getElementById('recGrid');
    const importRefreshBtn = document.getElementById('importRefreshBtn');
    const profileSection = document.getElementById('profileSection');

    // Default Volume 30%
    const audioPlayer = document.getElementById('audioPlayer');
    const btnPlayPause = document.getElementById('btnPlayPause');
    const volSlider = document.getElementById('volSlider');

    if (audioPlayer) {
        audioPlayer.volume = 0.3;

        // Sync Initial Slider Volume
        if (volSlider) volSlider.value = audioPlayer.volume;

        // Play/Pause Button Logic
        if (btnPlayPause) {
            btnPlayPause.addEventListener('click', () => {
                if (audioPlayer.paused) {
                    audioPlayer.play();
                } else {
                    audioPlayer.pause();
                }
            });
        }

        // Volume Slider Logic
        if (volSlider) {
            volSlider.addEventListener('input', (e) => {
                audioPlayer.volume = e.target.value;
            });
        }

        // Sync UI with Audio State
        audioPlayer.addEventListener('play', () => {
            if (btnPlayPause) btnPlayPause.innerText = '❚❚';
        });

        audioPlayer.addEventListener('pause', () => {
            if (btnPlayPause) btnPlayPause.innerText = '▶';
        });


        audioPlayer.addEventListener('volumechange', () => {
            if (volSlider) volSlider.value = audioPlayer.volume;
        });
    }

    // Close Player Logic
    const closePlayerBtn = document.getElementById('closePlayerBtn');
    if (closePlayerBtn && audioPlayer) {
        closePlayerBtn.addEventListener('click', () => {
            const globalPlayer = document.getElementById('globalPlayer');
            if (globalPlayer) {
                globalPlayer.classList.remove('active');
            }
            audioPlayer.pause();
        });
    }

    // Move Player Logic (Dock)
    const movePlayerBtn = document.getElementById('movePlayerBtn');
    if (movePlayerBtn) {
        movePlayerBtn.addEventListener('click', () => {
            const globalPlayer = document.getElementById('globalPlayer');
            if (globalPlayer) {
                // Cycle: Bottom (default) -> Right -> Left -> Bottom
                if (globalPlayer.classList.contains('side-mode')) {
                    // Right -> Left
                    globalPlayer.classList.remove('side-mode');
                    globalPlayer.classList.add('side-mode-left');
                } else if (globalPlayer.classList.contains('side-mode-left')) {
                    // Left -> Bottom
                    globalPlayer.classList.remove('side-mode-left');
                } else {
                    // Bottom -> Right
                    globalPlayer.classList.add('side-mode');
                }
            }
        });
    }

    // Store current recommendations for specific exclusion during refresh
    let currentRecs = [];

    // Helper function for API requests with automatic retry
    async function fetchWithRetry(url, options = {}, maxRetries = 2) {
        let lastError;

        for (let attempt = 0; attempt <= maxRetries; attempt++) {
            try {
                console.log(`[API] Attempt ${attempt + 1}/${maxRetries + 1}: ${options.method || 'GET'} ${url}`);

                const response = await fetch(url, {
                    ...options,
                    signal: AbortSignal.timeout(30000) // 30 second timeout
                });

                if (response.ok) {
                    return response;
                }

                // If it's a 5xx error, retry
                if (response.status >= 500 && attempt < maxRetries) {
                    console.warn(`[API] Server error ${response.status}, retrying in ${Math.pow(2, attempt)}s...`);
                    lastError = new Error(`Server error: ${response.status}`);
                    await new Promise(resolve => setTimeout(resolve, 1000 * Math.pow(2, attempt)));
                    continue;
                }

                // For 4xx errors, don't retry
                if (response.status >= 400 && response.status < 500) {
                    throw new Error(`Client error: ${response.status}`);
                }

                return response;
            } catch (error) {
                lastError = error;

                // Retry on network errors
                if (attempt < maxRetries && (error.name === 'TypeError' || error.name === 'NetworkError' || error.name === 'TimeoutError' || error.name === 'AbortError')) {
                    console.warn(`[API] Network error, retrying in ${Math.pow(2, attempt)}s... (${error.message})`);
                    await new Promise(resolve => setTimeout(resolve, 1000 * Math.pow(2, attempt)));
                    continue;
                }

                throw error;
            }
        }

        throw lastError;
    }

    // --- UI Transition Helpers ---
    function switchLayoutToResults(activeResultId) {
        document.body.classList.add('mode-results');

        // Explicitly hide the Dig Deeper button container to avoid confusion
        const tasteTab = document.getElementById('tab-taste');
        if (tasteTab) {
            const btn = tasteTab.querySelector('.analyze-btn');
            if (activeResultId === 'results' && btn) btn.style.display = 'none';
        }

        ['results', 'artistResults', 'trackResults', 'genreContainer'].forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;

            if (id === activeResultId) {
                if (id === 'results') {
                    el.classList.add('visible');
                    el.style.display = 'flex'; // Enforce flex
                } else {
                    el.style.display = 'block';
                }
            } else {
                if (id === 'results') {
                    el.classList.remove('visible');
                    el.style.display = 'none';
                } else {
                    el.style.display = 'none';
                }
            }
        });
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    const backHomeBtn = document.getElementById('backHomeBtn');
    if (backHomeBtn) {
        backHomeBtn.addEventListener('click', () => {
            document.body.classList.remove('mode-results');
            ['results', 'artistResults', 'trackResults', 'genreContainer'].forEach(id => {
                const el = document.getElementById(id);
                if (!el) return;
                if (id === 'results') el.classList.remove('visible');
                else el.style.display = 'none';
            });
        });
    }

    // Helper: Enable Enter key to trigger buttons
    function setupEnterKey(inputId, buttonId) {
        const input = document.getElementById(inputId);
        const btn = document.getElementById(buttonId);
        if (input && btn) {
            input.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') {
                    btn.click();
                }
            });
        }
    }

    // Setup Enter Keys
    setupEnterKey('playlistUrl', 'analyzeBtn');
    setupEnterKey('artistInput', 'artistBtn');
    setupEnterKey('trackInput', 'trackBtn');
    setupEnterKey('trackArtistInput', 'trackBtn'); // Also for artist field in track dig
    setupEnterKey('genreInput', 'genreBtn');

    // Store imported tracks to use for deduplication
    let importedTracks = [];

    // --- Unified Loader & Layout ---
    function showGlobalLoader() {
        // 1. Switch layout to Results Mode immediately
        document.body.classList.add('mode-results');

        // 2. Hide all result containers & Show Loader
        ['artistResults', 'trackResults', 'genreContainer', 'results'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none'; // logic varies slightly but hiding wrapper works
            if (id === 'results') el.classList.remove('visible');
        });

        // Ensure wrappers are hidden (Artist/Track specific wrappers added recently in HTML)
        const specificWrappers = ['artistResults', 'trackResults'];
        specificWrappers.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = 'none';
        });

        const loader = document.getElementById('loader');
        if (loader) loader.style.display = 'block';

        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    function hideGlobalLoader() {
        const loader = document.getElementById('loader');
        if (loader) loader.style.display = 'none';
    }

    // Helper to get all known tracks (Imported + Gems)
    async function getKnownTracks() {
        const known = new Set();

        // Add imported tracks in "Name - Artist" format
        if (importedTracks) {
            importedTracks.forEach(t => {
                const artist = typeof t.artist === 'string' ? t.artist : (t.artist?.name || '');
                if (t.name && artist) {
                    known.add(`${t.name} - ${artist}`);
                }
            });
        }

        // Add gems (fetch fresh) in "Name - Artist" format
        try {
            const res = await fetch(`${API_BASE}/liked`);
            const gems = await res.json();
            gems.forEach(t => {
                if (t.name && t.artist) {
                    known.add(`${t.name} - ${t.artist}`);
                }
            });
        } catch (e) { /* ignore */ }

        return Array.from(known);
    }

    analyzeBtn.addEventListener('click', async () => {
        const url = urlInput.value.trim();
        if (!url) {
            alert('Please enter a playlist URL');
            return;
        }

        // Reset UI
        showGlobalLoader();
        analyzeBtn.disabled = true;

        try {
            // Step 1: Import Playlist
            const tracks = await importPlaylist(url);
            importedTracks = tracks; // Store for deduplication

            // Step 2: Analyze & Recommend
            const result = await analyzeTracks(tracks);

            // Step 3: Render Results
            renderProfile(result.profile);
            renderRecommendations(result.recommendations);

            hideGlobalLoader();
            switchLayoutToResults('results');

            // Show Refresh Button
            if (importRefreshBtn) importRefreshBtn.style.display = 'inline-block';

            // Store recs for refresh exclusion
            currentRecs = result.recommendations.map(r => `${r.name} - ${r.artist}`);
        } catch (error) {
            console.error(error);
            alert('Error: ' + error.message);
            hideGlobalLoader();
        } finally {
            analyzeBtn.disabled = false;
        }
    });

    async function importPlaylist(url) {
        let endpoint = '';
        if (url.includes('music.apple.com')) {
            if (url.includes('/library/')) {
                throw new Error('This looks like a private Library link. Please use the "Share" -> "Copy Link" option to get a public URL.');
            }
            endpoint = '/apple-music';
        } else if (url.includes('youtube.com') || url.includes('music.youtube.com')) {
            endpoint = '/youtube-music';
        } else if (url.includes('spotify.com')) {
            endpoint = '/spotify';
        } else {
            throw new Error('Unsupported URL. Use Apple Music, YouTube Music, or Spotify.');
        }

        const response = await fetch(`${API_BASE}${endpoint}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ url: url })
        });

        if (!response.ok) throw new Error('Failed to import playlist');
        const data = await response.json();
        return data.tracks;
    }

    async function analyzeTracks(tracks) {
        const response = await fetch(`${API_BASE}/analyze`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ tracks: tracks })
        });

        if (!response.ok) throw new Error('Failed to analyze profile');
        return await response.json();
        if (!response.ok) throw new Error('Failed to analyze profile');
        return await response.json();
    }

    // --- Import Refresh Logic ---
    // --- Import Refresh Logic ---
    if (importRefreshBtn) {
        importRefreshBtn.addEventListener('click', async () => {
            importRefreshBtn.classList.add('loading');

            try {
                // Determine tracks based on source
                let tracksToAnalyze = [];
                if (window.activeSource === 'liked') {
                    // Fetch latest liked tracks
                    const res = await fetch(`${API_BASE}/liked`);
                    const liked = await res.json();
                    tracksToAnalyze = liked.map(t => ({ name: t.name, artist: t.artist }));
                } else {
                    // Default to imported tracks
                    tracksToAnalyze = importedTracks;
                }

                if (!tracksToAnalyze || tracksToAnalyze.length === 0) {
                    alert("No tracks to refresh from!");
                    return;
                }

                //  Gems list (Liked songs from backend)
                const knownTracks = await getKnownTracks();
                const recsToExclude = currentRecs || [];

                // Use currentUser for multi-user support
                const userParam = currentUser ? `?user=${encodeURIComponent(currentUser)}` : '';
                const res = await fetch(`${API_BASE}/analyze-and-recommend${userParam}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        tracks: tracksToAnalyze,
                        exclude_ids: [...knownTracks, ...recsToExclude]
                    })
                });

                if (!res.ok) throw new Error("Refresh failed");
                const result = await res.json();

                renderRecommendations(result.recommendations);
                currentRecs = result.recommendations.map(r => `${r.name} - ${r.artist}`);

            } catch (e) {
                console.error(e);
                alert("Refresh failed: " + e.message);
            } finally {
                importRefreshBtn.classList.remove('loading');
            }
        });
    }

    function renderProfile(profile) {
        if (profileSection) profileSection.style.display = 'block';
        tagsContainer.innerHTML = '';

        // Combine artists and tags for a rich tag cloud
        const items = [
            ...profile.top_tags.slice(0, 8).map(t => ({ text: t.tag, type: 'tag' })),
            ...profile.top_artists.slice(0, 3).map(a => ({ text: a.artist, type: 'artist' }))
        ];

        items.forEach(item => {
            const span = document.createElement('span');
            span.className = 'tag';
            span.textContent = `#${item.text}`;
            if (item.type === 'artist') {
                span.style.background = 'rgba(29, 185, 84, 0.2)';
                span.style.borderColor = 'rgba(29, 185, 84, 0.3)';
            }
            tagsContainer.appendChild(span);
        });
    }

    // --- Tab Switching Logic ---
    const tabs = document.querySelectorAll('.tab-btn');
    const tabContents = document.querySelectorAll('.tab-content');

    tabs.forEach(tab => {
        tab.addEventListener('click', (e) => {
            e.preventDefault();
            // PERSISTENCE CHECK:
            // If we are already in 'mode-results', we MUST PRESERVE it.
            // We only switch the input tab.
            const isResultsMode = document.body.classList.contains('mode-results');

            if (isResultsMode) {
                // Determine if we need to do anything special? No.
                // Just let the input switch.
                console.log('Maintaining Results Mode on Tab Switch');
            } else {
                console.log('Switching Tabs in Home Mode');
            }

            // Always ensure My Taste button is reset (in case we return to it)
            const tasteTab = document.getElementById('tab-taste');
            if (tasteTab) {
                tasteTab.style.removeProperty('display');
                const btn = tasteTab.querySelector('.analyze-btn');
                if (btn) btn.style.display = 'block';
            }

            // Switch Active Tab
            tabs.forEach(t => t.classList.remove('active'));
            tabContents.forEach(c => c.classList.remove('active'));

            tab.classList.add('active');
            const target = document.getElementById(`tab-${tab.dataset.tab}`);
            if (target) {
                target.classList.add('active');
            }
        });
    });

    // --- Artist Digging ---
    const artistBtn = document.getElementById('artistBtn');
    const artistRefreshBtn = document.getElementById('artistRefreshBtn');
    const artistInput = document.getElementById('artistInput');
    const artistLimit = document.getElementById('artistLimit');
    const artistContainer = document.getElementById('artistResults'); // Wrapper used for switching
    // New Grid ID
    const artistGrid = document.getElementById('artistGrid');

    // Function to perform Artist Digging
    async function digArtist(reset = false) {
        const artist = artistInput.value.trim();
        const limit = artistLimit ? artistLimit.value.trim() : '';

        if (!artist) return;

        try {
            if (reset) {
                artistGrid.innerHTML = '';
            }

            const loadingText = reset ? "Loading..." : "Digging...";
            if (!reset) {
                artistBtn.innerText = loadingText;
                showGlobalLoader();
            } else {
                artistRefreshBtn.classList.add('loading');
            }

            const knownTracks = await getKnownTracks();

            const payload = {
                query: artist,
                exclude_tracks: knownTracks
            };
            if (limit) payload.limit = parseInt(limit, 10);

            const res = await fetchWithRetry(`${API_BASE}/dig/artist/recommend`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json();

            // Toggle Visibility of Wrapper
            switchLayoutToResults('artistResults');

            // If refreshing, maybe clear first? Yes.
            if (reset) artistGrid.innerHTML = '';

            renderRecommendations(data.tracks, artistGrid);

            // Show Refresh Button after first search
            artistRefreshBtn.style.display = 'grid'; // Matches the CSS fix (grid/place-items)

        } catch (e) {
            alert("Failed to dig artist: " + e.message);
        } finally {
            if (!reset) {
                artistBtn.innerText = "Dig Artist";
                hideGlobalLoader();
            } else {
                artistRefreshBtn.classList.remove('loading');
            }
        }
    }

    artistBtn.addEventListener('click', () => digArtist(false));
    artistRefreshBtn.addEventListener('click', () => digArtist(true));

    // Allow Enter key to trigger artist search
    artistInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') digArtist(false);
    });


    // --- Track Digging ---
    const trackBtn = document.getElementById('trackBtn');
    const trackRefreshBtn = document.getElementById('trackRefreshBtn');
    const trackInput = document.getElementById('trackInput');
    const trackArtistInput = document.getElementById('trackArtistInput');
    
    // New Inputs
    const trackLimit = document.getElementById('trackLimit');
    const energyMin = document.getElementById('energyMin');
    const energyMax = document.getElementById('energyMax');
    const valenceMin = document.getElementById('valenceMin');
    const valenceMax = document.getElementById('valenceMax');

    const trackContainer = document.getElementById('trackResults'); // Wrapper
    // New Grid ID
    const trackGrid = document.getElementById('trackGrid');

    async function digTrack(reset = false) {
        const query = trackInput.value.trim();
        const artist = trackArtistInput.value.trim();
        
        // Read optional params
        const limit = trackLimit ? trackLimit.value.trim() : '';
        const eMin = energyMin ? energyMin.value.trim() : '';
        const eMax = energyMax ? energyMax.value.trim() : '';
        const vMin = valenceMin ? valenceMin.value.trim() : '';
        const vMax = valenceMax ? valenceMax.value.trim() : '';

        if (!query) return;

        try {
            if (!reset) {
                trackBtn.innerText = "Digging...";
                showGlobalLoader();
            } else {
                trackRefreshBtn.classList.add('loading');
            }

            // Search Track with Artist context
            let searchUrl = `${API_BASE}/dig/track/search?q=${encodeURIComponent(query)}`;
            if (artist) {
                searchUrl += `&artist=${encodeURIComponent(artist)}`;
            }
            // Append new params
            if (limit) searchUrl += `&limit=${encodeURIComponent(limit)}`;
            if (eMin) searchUrl += `&energy_min=${encodeURIComponent(eMin)}`;
            if (eMax) searchUrl += `&energy_max=${encodeURIComponent(eMax)}`;
            if (vMin) searchUrl += `&valence_min=${encodeURIComponent(vMin)}`;
            if (vMax) searchUrl += `&valence_max=${encodeURIComponent(vMax)}`;

            const searchRes = await fetch(searchUrl);
            const searchData = await searchRes.json();

            if (searchData.length === 0) {
                alert("Track not found!");
                hideGlobalLoader();
                return;
            }

            // Take first match
            const bestMatch = searchData[0];
            const knownTracks = await getKnownTracks();

            // Dig Recommendations
            const recPayload = {
                query: bestMatch.name,
                artist: bestMatch.artist,
                exclude_tracks: knownTracks
            };
            if (limit) recPayload.limit = parseInt(limit, 10);

            const recRes = await fetch(`${API_BASE}/dig/track/recommend`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(recPayload)
            });
            const recData = await recRes.json();

            // Toggle Wrapper
            switchLayoutToResults('trackResults');

            if (reset) trackGrid.innerHTML = '';
            renderRecommendations(recData, trackGrid);

            trackRefreshBtn.style.display = 'grid'; // CSS fix

        } catch (e) {
            console.error(e);
            alert("Failed to dig track: " + e.message);
        } finally {
            if (!reset) {
                trackBtn.innerText = "Dig Track";
                hideGlobalLoader();
            } else {
                trackRefreshBtn.classList.remove('loading');
            }
        }
    }

    trackBtn.addEventListener('click', () => digTrack(false));
    trackRefreshBtn.addEventListener('click', () => digTrack(true));

    // Allow Enter key to trigger track search
    trackInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') digTrack(false);
    });
    trackArtistInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') digTrack(false);
    });


    // --- Genre Digging (Mind Map) ---
    const genreBtn = document.getElementById('genreBtn');
    const genreRefreshBtn = document.getElementById('genreRefreshBtn');
    const genreInput = document.getElementById('genreInput');
    const genreLimit = document.getElementById('genreLimit'); // New
    const genreSelector = document.getElementById('genreSelector');
    const genreContainer = document.getElementById('genreContainer');
    const mindMap = document.getElementById('mindMap');
    const genreTracks = document.getElementById('genreTracks');

    // Genre Selector: Auto-fill input when genre is selected
    if (genreSelector) {
        genreSelector.addEventListener('change', () => {
            if (genreSelector.value) {
                genreInput.value = genreSelector.value;
            }
        });
    }

    async function digGenre(reset = false) {
        const genre = genreInput.value.trim();
        const limit = genreLimit ? genreLimit.value.trim() : '';

        if (!genre) return;

        try {
            if (!reset) {
                genreBtn.innerText = "Exploring...";
                showGlobalLoader();
            } else {
                genreRefreshBtn.classList.add('loading');
            }

            // 1. Get Interaction Map (Only on first load)
            let mapData = null;
            if (!reset) {
                const userParam = currentUser ? `&user=${encodeURIComponent(currentUser)}` : '';
                const limitParam = limit ? `&limit=${encodeURIComponent(limit)}` : '';
                
                const mapRes = await fetch(`${API_BASE}/dig/genre/map?genre=${encodeURIComponent(genre)}${userParam}${limitParam}`);
                if (mapRes.ok) {
                    mapData = await mapRes.json();
                }
            }

            // 2. Get Top Tracks
            const knownTracks = await getKnownTracks();
            const userParam = currentUser ? `?user=${encodeURIComponent(currentUser)}` : '';
            
            const payload = {
                query: genre,
                exclude_tracks: knownTracks
            };
            if (limit) payload.limit = parseInt(limit, 10);

            const trackRes = await fetch(`${API_BASE}/dig/genre/tracks${userParam}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const trackData = await trackRes.json();

            if (reset) genreTracks.innerHTML = '';
            renderRecommendations(trackData, genreTracks);

            // Show results
            hideGlobalLoader();
            switchLayoutToResults('genreContainer');

            // Render Mind Map AFTER layout switch (and transition)
            if (mapData) {
                setTimeout(() => {
                    renderMindMap(mapData.center, mapData.related);
                }, 550); // Ensure container width is stable
            }

            genreRefreshBtn.style.display = 'grid';

        } catch (e) {
            console.error(e);
            alert("Failed to explore genre");
        } finally {
            if (!reset) {
                genreBtn.innerText = "Explore Universe";
                hideGlobalLoader();
            } else {
                genreRefreshBtn.classList.remove('loading');
            }
        }
    }

    genreBtn.addEventListener('click', () => digGenre(false));
    genreRefreshBtn.addEventListener('click', () => digGenre(true));

    // Allow Enter key to trigger genre search
    genreInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') digGenre(false);
    });

    function renderMindMap(center, related) {
        mindMap.innerHTML = '';

        const width = mindMap.clientWidth || 800;
        const height = mindMap.clientHeight || 500;
        const centerX = width / 2;
        const centerY = height / 2;

        // Center Node
        const centerNode = document.createElement('div');
        centerNode.className = 'map-node center';
        centerNode.innerText = center;
        centerNode.style.left = `${centerX}px`;
        centerNode.style.top = `${centerY}px`;
        centerNode.style.transform = 'translate(-50%, -50%)';
        mindMap.appendChild(centerNode);

        // Organic Scattered Layout with Collision Detection
        const count = related.length;
        const baseRadius = Math.min(width, height) * 0.38; // Increased from 0.35
        const placedNodes = [{ x: centerX, y: centerY, radius: 80 }]; // Track placed nodes

        related.forEach((tag, i) => {
            const node = document.createElement('div');
            node.className = 'map-node related';
            node.innerText = tag;

            // Random size for organic feel
            const size = 80 + Math.random() * 40;
            const nodeRadius = size / 2;
            node.style.width = `${size}px`;
            node.style.height = `${size}px`;

            // Try to find a non-overlapping position
            let x, y;
            let attempts = 0;
            const maxAttempts = 50;
            let placed = false;

            while (!placed && attempts < maxAttempts) {
                // Calculate Position with organic randomness
                const baseAngle = (i / count) * 2 * Math.PI;
                const angleJitter = (Math.random() - 0.5) * 0.6; // Reduced jitter
                const angle = baseAngle + angleJitter;

                // Vary the radius, push nodes further out on failed attempts
                const radiusJitter = (Math.random() - 0.5) * 0.3;
                const expandFactor = 1 + (attempts * 0.02); // Gradually expand
                const radius = baseRadius * (1 + radiusJitter) * expandFactor;

                x = centerX + Math.cos(angle) * radius;
                y = centerY + Math.sin(angle) * radius;

                // Check collision with all placed nodes
                let collision = false;
                for (const placedNode of placedNodes) {
                    const dx = x - placedNode.x;
                    const dy = y - placedNode.y;
                    const distance = Math.sqrt(dx * dx + dy * dy);
                    const minDistance = nodeRadius + placedNode.radius + 10; // 10px buffer

                    if (distance < minDistance) {
                        collision = true;
                        break;
                    }
                }

                if (!collision) {
                    placed = true;
                    placedNodes.push({ x, y, radius: nodeRadius });
                }
                attempts++;
            }

            // Use the last calculated position (even if overlapping after max attempts)

            node.style.left = `${x}px`;
            node.style.top = `${y}px`;
            node.style.transform = 'translate(-50%, -50%)';

            // Randomize Animation
            node.style.animationDelay = `-${Math.random() * 5}s`;
            node.style.animationDuration = `${6 + Math.random() * 4}s`;

            node.onclick = () => {
                genreInput.value = tag;
                genreBtn.click();
            };

            mindMap.appendChild(node);
        });
    }

    // --- My Taste Mode ---
    const digDeepBtn = document.getElementById('digDeepBtn');
    digDeepBtn.addEventListener('click', async () => {
        // Fetch liked gems first
        try {
            digDeepBtn.innerText = "Analyzing Gems...";
            showGlobalLoader(); // Use global loader

            const res = await fetch(`${API_BASE}/liked`);
            const likedTracks = await res.json();

            if (likedTracks.length < 3) {
                alert("You need at least 3 gems to dig deeper! Go like some songs first.");
                hideGlobalLoader(); // Hide if returning early
                return;
            }

            // Convert to format expectation of analyze endpoint
            // LikedTrackResponse: { trackId, name, artist, albumCoverUrl, rating }
            // Analyze expects: { tracks: [ { name, artist } ] }
            const payload = {
                tracks: likedTracks.map(t => ({ name: t.name, artist: t.artist }))
            };

            // Call Analyze
            const analyzeRes = await fetch(`${API_BASE}/analyze`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await analyzeRes.json();

            // Switch to Results Tab (hidden one, or just show in taste tab?)
            // Let's show in the main Results section below the tabs
            hideGlobalLoader();

            // Force Hide the Input Tab manually to guarantee UI switch
            const tasteTab = document.getElementById('tab-taste');
            if (tasteTab) tasteTab.style.setProperty('display', 'none', 'important');

            // Enable Refresh Button for My Taste
            window.activeSource = 'liked';
            const importRefreshBtn = document.getElementById('importRefreshBtn');
            if (importRefreshBtn) importRefreshBtn.style.display = 'block'; // Make sure it's visible

            switchLayoutToResults('results');
            renderProfile(data.profile);
            renderRecommendations(data.recommendations);

        } catch (e) {
            alert("Digging failed: " + e.message);
            hideGlobalLoader();
        } finally {
            digDeepBtn.innerText = "Dig Deeper (Bandit Recommendation)";
        }
    });

    // Helper: Modified renderRecommendations to accept container
    function renderRecommendations(recs, container = recGrid) {
        container.innerHTML = '';
        recs.forEach(rec => {
            const card = document.createElement('div');
            card.className = 'track-card';

            const imgUrl = rec.image || rec.album_cover_url || 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="300" height="300"%3E%3Crect fill="%23111" width="300" height="300"/%3E%3Ctext fill="%23fff" font-family="Arial" font-size="20" x="50%25" y="50%25" text-anchor="middle" dy=".3em"%3ENo Image%3C/text%3E%3C/svg%3E';

            // Image Container
            const imageContainer = document.createElement('div');
            imageContainer.className = 'track-image-container';

            const albumArt = document.createElement('img');
            albumArt.src = imgUrl;
            albumArt.className = 'album-art';
            albumArt.loading = 'lazy';

            const overlay = document.createElement('div');
            overlay.className = 'play-overlay';

            if (rec.preview_url) {
                overlay.onclick = () => playTrack(rec.preview_url, rec.name, rec.artist, imgUrl);
                const playIcon = document.createElement('div');
                playIcon.className = 'play-btn-icon';
                overlay.appendChild(playIcon);
            } else {
                // Fallback: YouTube Search
                overlay.style.cursor = 'pointer';
                overlay.onclick = () => {
                    const query = encodeURIComponent(`${rec.name} ${rec.artist}`);
                    // Fetch top video ID from backend for direct playback
                    fetch(`${API_BASE}/dig/youtube_video?query=${query}`)
                        .then(res => res.json())
                        .then(data => {
                            if (data.videoId) {
                                window.open(`https://www.youtube.com/watch?v=${data.videoId}`, '_blank');
                            } else {
                                window.open(`https://www.youtube.com/results?search_query=${query}`, '_blank');
                            }
                        })
                        .catch(() => {
                            window.open(`https://www.youtube.com/results?search_query=${query}`, '_blank');
                        });
                };

                const playIcon = document.createElement('div');
                playIcon.className = 'play-btn-icon';
                // Differentiate visually (optional, maybe red tint?)
                playIcon.style.background = '#ff0000'; // YouTube Red
                overlay.appendChild(playIcon);

                const ytLabel = document.createElement('div');
                ytLabel.innerText = "Watch on YouTube";
                ytLabel.style.color = '#fff';
                ytLabel.style.fontSize = '0.75rem';
                ytLabel.style.marginTop = '60px'; // Push below icon
                ytLabel.style.fontWeight = '600';
                overlay.appendChild(ytLabel);
            }

            // Like Button
            const likeBtn = document.createElement('button');
            likeBtn.className = 'like-btn';
            likeBtn.innerHTML = '♥';
            likeBtn.onclick = (e) => {
                e.stopPropagation();
                toggleLike(rec, imgUrl, likeBtn);
            };

            imageContainer.appendChild(albumArt);
            imageContainer.appendChild(overlay); // Always append overlay (handles both Preview and YouTube Fallback)
            imageContainer.appendChild(likeBtn);

            // Track Info
            const info = document.createElement('div');
            info.className = 'track-info';

            const title = document.createElement('h3');
            title.innerText = rec.name;

            const artist = document.createElement('p');
            artist.innerText = rec.artist;

            info.appendChild(title);
            info.appendChild(artist);

            card.appendChild(imageContainer);
            card.appendChild(info);

            container.appendChild(card);
        });
    }

    window.playTrack = function (url, title, artist, img) {
        if (!url) return;

        const player = document.getElementById('audioPlayer');

        // Reset Error Handler to avoid duplicate alerts
        player.onerror = null;
        player.onabort = null;

        if (!player.paused) {
            player.pause();
            player.currentTime = 0;
        }

        playerArt.src = img;
        playerTitle.textContent = title;
        playerArtist.textContent = artist;

        // **Fallback System**: If audio fails to load, open YouTube
        player.onerror = () => {
            console.warn("Playback failed, switching to YouTube Fallback.");

            // Only trigger if we are currently trying to play this specific track
            if (player.src === url) {
                const query = encodeURIComponent(`${title} ${artist}`);

                // 1. Open Tab Immediately
                const newTab = window.open('', '_blank');
                if (newTab) {
                    newTab.document.write(`
                        <html><body style="background:#000;color:#fff;display:flex;justify-content:center;align-items:center;height:100%;font-family:sans-serif;">
                            <h2>🎬 Audio Unavailable. Finding Video...</h2>
                        </body></html>
                    `);
                }

                // 2. Fetch Video ID
                fetch(`${API_BASE}/dig/youtube_video?query=${query}`)
                    .then(res => res.json())
                    .then(data => {
                        if (data.videoId && newTab) {
                            newTab.location.href = `https://www.youtube.com/watch?v=${data.videoId}`;
                        } else if (newTab) {
                            newTab.location.href = `https://www.youtube.com/results?search_query=${query}`;
                        }
                    })
                    .catch(() => {
                        if (newTab) newTab.location.href = `https://www.youtube.com/results?search_query=${query}`;
                    });
            }
        };

        player.src = url;

        player.play().catch(e => {
            console.log("Playback start failed:", e);
            // Ignore autoplay blocks, only handle source errors via onerror
        });

        globalPlayer.classList.add('active');
    }
    // --- My Gems (Liked Tracks) ---
    const myGemsBtn = document.getElementById('myGemsBtn');
    const gemsModal = document.getElementById('gemsModal');
    const closeModal = document.querySelector('.close-modal');
    const gemsList = document.getElementById('gemsList');
    const exportClipboardBtn = document.getElementById('exportClipboardBtn');

    if (myGemsBtn) {
        myGemsBtn.addEventListener('click', async () => {
            gemsModal.style.display = 'block';
            await loadLikedTracks();
        });
    }

    if (closeModal) {
        closeModal.addEventListener('click', () => {
            gemsModal.style.display = 'none';
        });
    }

    window.onclick = (event) => {
        if (event.target == gemsModal) {
            gemsModal.style.display = 'none';
        }
    };

    async function loadLikedTracks() {
        gemsList.innerHTML = '<p style="color:#aaa;">Loading gems...</p>';
        try {
            const res = await fetch(`${API_BASE}/liked`);
            const tracks = await res.json();

            if (tracks.length === 0) {
                gemsList.innerHTML = '<p style="color:#aaa;">No gems collected yet. Go dig some!</p>';
                return;
            }

            gemsList.innerHTML = '';
            tracks.forEach(track => {
                const item = document.createElement('div');
                item.className = 'gem-item';
                item.style.display = 'flex';
                item.style.alignItems = 'center';
                item.style.gap = '1rem';
                item.style.marginBottom = '1rem';
                item.style.padding = '0.5rem';
                item.style.background = 'rgba(255,255,255,0.05)';
                item.style.borderRadius = '8px';

                const img = document.createElement('img');
                img.src = track.albumCoverUrl || 'https://via.placeholder.com/50';
                img.style.width = '50px';
                img.style.height = '50px';
                img.style.borderRadius = '4px';

                const text = document.createElement('div');
                text.innerHTML = `<strong>${track.name}</strong><br><span style="color:#bbb; font-size:0.9rem;">${track.artist}</span>`;

                item.appendChild(img);
                item.appendChild(text);
                gemsList.appendChild(item);
            });
        } catch (e) {
            gemsList.innerHTML = '<p style="color:red;">Failed to load gems.</p>';
        }
    }

    if (exportClipboardBtn) {
        exportClipboardBtn.addEventListener('click', () => {
            const items = gemsList.querySelectorAll('.gem-item');
            if (items.length === 0) return;

            let textToCopy = "";
            items.forEach(item => {
                const textDiv = item.querySelector('div');
                const title = textDiv.querySelector('strong').innerText;
                const artist = textDiv.querySelector('span').innerText;
                textToCopy += `${title} - ${artist}\n`;
            });

            navigator.clipboard.writeText(textToCopy).then(() => {
                const originalText = exportClipboardBtn.innerText;
                exportClipboardBtn.innerText = "✅ Copied!";
                setTimeout(() => {
                    exportClipboardBtn.innerText = originalText;
                }, 2000);
            });
        });
    }

    // --- Like / Feedback Logic ---
    window.toggleLike = async function (track, imgUrl, btnElement) {
        // Optimistic UI update
        const isLiked = btnElement.classList.contains('liked');
        if (isLiked) {
            // Already liked, do nothing or unlike?
            // "Like" usually means "Save". Clicking again might mean nothing 
            // OR usually it removes it. Let's assume remove is hard for now without ID.
            // But for now, just animate it.
            return;
        }

        btnElement.classList.add('liked');
        btnElement.style.color = '#ff5555';

        try {
            // Send Rating: 5 for Like
            await fetch(`${API_BASE}/feedback`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    track_id: track.id || track.name, // Fallback if no ID
                    rating: 5,
                    trackName: track.name,
                    artistName: track.artist,
                    albumCoverUrl: imgUrl
                })
            });
        } catch (e) {
            console.error("Failed to like track", e);
            // Revert UI if failed
            btnElement.classList.remove('liked');
            btnElement.style.color = 'inherit';
        }
    };
});
