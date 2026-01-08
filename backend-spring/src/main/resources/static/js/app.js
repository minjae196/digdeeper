const API_BASE = '/api/playlist';

document.addEventListener('DOMContentLoaded', () => {
    const analyzeBtn = document.getElementById('analyzeBtn');
    const urlInput = document.getElementById('playlistUrl');
    const loader = document.getElementById('loader');
    const resultsSection = document.getElementById('results');
    const tagsContainer = document.getElementById('tags');
    const recGrid = document.getElementById('recGrid');
    const importRefreshBtn = document.getElementById('importRefreshBtn');

    // Store current recommendations for specific exclusion during refresh
    let currentRecs = [];

    // Store imported tracks to use for deduplication
    let importedTracks = [];

    // Helper to get all known tracks (Imported + Gems)
    async function getKnownTracks() {
        const known = new Set();

        // Add imported
        if (importedTracks) {
            importedTracks.forEach(t => known.add(t.name.toLowerCase()));
        }

        // Add gems (fetch fresh)
        try {
            const res = await fetch(`${API_BASE}/liked`);
            const gems = await res.json();
            gems.forEach(t => known.add(t.name.toLowerCase()));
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
        resultsSection.classList.remove('visible');
        loader.style.display = 'block';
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

            loader.style.display = 'none';
            loader.style.display = 'none';
            resultsSection.classList.add('visible');

            // Show Refresh Button
            if (importRefreshBtn) importRefreshBtn.style.display = 'inline-block';

            // Store recs for refresh exclusion
            currentRecs = result.recommendations.map(r => `${r.name} - ${r.artist}`);
        } catch (error) {
            console.error(error);
            alert('Error: ' + error.message);
            loader.style.display = 'none';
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
    if (importRefreshBtn) {
        importRefreshBtn.addEventListener('click', async () => {
            if (!importedTracks || importedTracks.length === 0) return;

            importRefreshBtn.classList.add('loading');

            try {
                // Get known tracks (Gems + Imported)
                const knownTracks = await getKnownTracks();

                // Add current displayed recommendations to exclusions to ensure freshness
                // (currentRecs is populated after every successful analysis)
                const recsToExclude = currentRecs || [];

                // We need to send ALL exclusions. 
                // However, analyzeTracks calls '/analyze' which only takes 'tracks'.
                // We need to use '/analyze-and-recommend' OR modify analyzeTracks to accept exclusions.
                // The current '/analyze' endpoint in main.py calls 'analyze_profile_endpoint' which doesn't seem to take exclusions directly?
                // Wait, in the Python code viewed earlier, 'analyze-and-recommend' TAKES exclusions.
                // We should use that endpoint for refreshing.

                // Let's manually call fetch here to be precise, rather than refactoring analyzeTracks which is used by initial load.

                const response = await fetch(`${API_BASE}-ml/analyze-and-recommend`, { // Bypassing Spring if needed, or use specific endpoint
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        tracks: importedTracks,
                        exclude_ids: [...knownTracks, ...recsToExclude]
                    })
                });

                // Ideally we should use the same endpoint as analyzeTracks but passed with exclusions.
                // Looking at app.js line 1, API_BASE = '/api/playlist'.
                // The backend-spring proxies '/api/playlist/analyze' to python.
                // Does Spring proxy pass extra fields? Usually yes.
                // Let's try sending exclude_ids to the existing helper if we modify it, OR just call direct here.
                // For safety and "hot fix" speed, I will use the direct port 8000 call if possible, OR just use the Spring endpoint if it supports it.
                // The user's previous context mentioned "Direct ML Service Calls: For prototyping speed... bypassing the Spring Boot proxy".
                // So I should call http://localhost:8000/analyze-and-recommend directly? 
                // Or /dig/analyze? 
                // Viewing main.py in previous turn showed: @app.post("/analyze-and-recommend")

                const res = await fetch('http://localhost:8000/analyze-and-recommend', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        tracks: importedTracks,
                        exclude_ids: [...knownTracks, ...recsToExclude]
                    })
                });

                if (!res.ok) throw new Error("Refresh failed");
                const result = await res.json();

                renderRecommendations(result.recommendations);
                currentRecs = result.recommendations.map(r => `${r.name} - ${r.artist}`);

            } catch (e) {
                alert("Refresh failed: " + e.message);
            } finally {
                importRefreshBtn.classList.remove('loading');
            }
        });
    }

    function renderProfile(profile) {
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
        tab.addEventListener('click', () => {
            // Remove active
            tabs.forEach(t => t.classList.remove('active'));
            tabContents.forEach(c => c.classList.remove('active'));

            // Add active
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
    const artistResults = document.getElementById('artistResults');

    // Function to perform Artist Digging
    async function digArtist(reset = false) {
        const artist = artistInput.value.trim();
        if (!artist) return;

        try {
            if (reset) {
                artistResults.innerHTML = '';
            }

            const loadingText = reset ? "Loading..." : "Digging...";
            if (!reset) artistBtn.innerText = loadingText;
            else artistRefreshBtn.classList.add('loading');

            const knownTracks = await getKnownTracks();

            const res = await fetch(`http://localhost:8000/dig/artist/recommend`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    query: artist,
                    exclude_tracks: knownTracks
                })
            });
            const data = await res.json();

            artistResults.style.display = 'grid';

            // If refreshing, maybe clear first? Yes.
            if (reset) artistResults.innerHTML = '';

            renderRecommendations(data.tracks, artistResults);

            // Show Refresh Button after first search
            artistRefreshBtn.style.display = 'flex';

        } catch (e) {
            alert("Failed to dig artist: " + e.message);
        } finally {
            if (!reset) artistBtn.innerText = "Dig Artist";
            else artistRefreshBtn.classList.remove('loading');
        }
    }

    artistBtn.addEventListener('click', () => digArtist(false));
    artistRefreshBtn.addEventListener('click', () => digArtist(true));


    // --- Track Digging ---
    const trackBtn = document.getElementById('trackBtn');
    const trackRefreshBtn = document.getElementById('trackRefreshBtn');
    const trackInput = document.getElementById('trackInput');
    const trackArtistInput = document.getElementById('trackArtistInput');
    const trackResults = document.getElementById('trackResults');

    async function digTrack(reset = false) {
        const query = trackInput.value.trim();
        const artist = trackArtistInput.value.trim();
        if (!query) return;

        try {
            if (!reset) trackBtn.innerText = "Digging...";
            else trackRefreshBtn.classList.add('loading');

            // Search Track with Artist context
            let searchUrl = `http://localhost:8000/dig/track/search?q=${encodeURIComponent(query)}`;
            if (artist) {
                searchUrl += `&artist=${encodeURIComponent(artist)}`;
            }

            const searchRes = await fetch(searchUrl);
            const searchData = await searchRes.json();

            if (searchData.length === 0) {
                alert("Track not found!");
                return;
            }

            // Take first match
            const bestMatch = searchData[0];
            const knownTracks = await getKnownTracks();

            // Dig Recommendations
            const recRes = await fetch(`http://localhost:8000/dig/track/recommend`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    query: bestMatch.name,
                    artist: bestMatch.artist,
                    exclude_tracks: knownTracks
                })
            });
            const recData = await recRes.json();

            trackResults.style.display = 'grid';

            if (reset) trackResults.innerHTML = '';
            renderRecommendations(recData, trackResults);

            trackRefreshBtn.style.display = 'flex';

        } catch (e) {
            console.error(e);
            alert("Failed to dig track: " + e.message);
        } finally {
            if (!reset) trackBtn.innerText = "Dig Track";
            else trackRefreshBtn.classList.remove('loading');
        }
    }

    trackBtn.addEventListener('click', () => digTrack(false));
    trackRefreshBtn.addEventListener('click', () => digTrack(true));


    // --- Genre Digging (Mind Map) ---
    const genreBtn = document.getElementById('genreBtn');
    const genreRefreshBtn = document.getElementById('genreRefreshBtn');
    const genreInput = document.getElementById('genreInput');
    const genreContainer = document.getElementById('genreContainer');
    const mindMap = document.getElementById('mindMap');
    const genreTracks = document.getElementById('genreTracks');

    async function digGenre(reset = false) {
        const genre = genreInput.value.trim();
        if (!genre) return;

        try {
            if (!reset) genreBtn.innerText = "Exploring...";
            else genreRefreshBtn.classList.add('loading');

            genreContainer.style.display = 'block';

            // 1. Get Interaction Map (Only on first load or if specific logic, but let's refresh everything)
            if (!reset) {
                // We don't need to refresh MindMap every time, just tracks.
                const mapRes = await fetch(`http://localhost:8000/dig/genre/map?genre=${encodeURIComponent(genre)}`);
                const mapData = await mapRes.json();
                renderMindMap(mapData.center, mapData.related);
            }

            // 2. Get Top Tracks
            const knownTracks = await getKnownTracks();
            const trackRes = await fetch(`http://localhost:8000/dig/genre/tracks`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    query: genre,
                    exclude_tracks: knownTracks
                })
            });
            const trackData = await trackRes.json();

            if (reset) genreTracks.innerHTML = '';
            renderRecommendations(trackData, genreTracks);

            genreRefreshBtn.style.display = 'flex';

        } catch (e) {
            alert("Failed to explore genre");
        } finally {
            if (!reset) genreBtn.innerText = "Explore Universe";
            else genreRefreshBtn.classList.remove('loading');
        }
    }

    genreBtn.addEventListener('click', () => digGenre(false));
    genreRefreshBtn.addEventListener('click', () => digGenre(true));

    function renderMindMap(center, related) {
        mindMap.innerHTML = '';

        // Create SVG Layer
        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.classList.add('map-svg');
        mindMap.appendChild(svg);

        const width = mindMap.offsetWidth;
        const height = mindMap.offsetHeight;
        const centerX = width / 2;
        const centerY = height / 2;

        // Center Node
        const centerNode = document.createElement('div');
        centerNode.className = 'map-node center';
        centerNode.innerText = center;
        // Position manually to ensure centering logic matches lines
        // CSS handles sizing, but let's set left/top to 50%
        mindMap.appendChild(centerNode);

        // Calculate orbital positions
        const radius = Math.min(width, height) * 0.35; // 35% of container size
        const total = related.length;

        related.forEach((tag, i) => {
            const angle = (i / total) * 2 * Math.PI - (Math.PI / 2); // Start at top

            // Randomize radius slightly for organic feel
            const organicRadius = radius + (Math.random() * 40 - 20);

            const x = centerX + Math.cos(angle) * organicRadius;
            const y = centerY + Math.sin(angle) * organicRadius;

            // Draw Line (Center to Node)
            const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
            line.setAttribute("x1", centerX);
            line.setAttribute("y1", centerY);
            line.setAttribute("x2", x);
            line.setAttribute("y2", y);
            line.classList.add('map-line');
            svg.appendChild(line);

            // Create Node
            const node = document.createElement('div');
            node.className = 'map-node related';
            node.innerText = tag;

            // Set position (centering the node div)
            // Node size is approx 100px, so offset by 50px
            node.style.left = `${x - 50}px`;
            node.style.top = `${y - 50}px`;

            // Add staggered animation delay
            node.style.animationDelay = `${Math.random() * 2}s`;

            node.onclick = () => {
                genreInput.value = tag;
                genreBtn.click();
            };

            // Hover effect on line
            node.addEventListener('mouseenter', () => {
                line.style.stroke = 'var(--accent-color)';
                line.style.strokeOpacity = '0.8';
            });
            node.addEventListener('mouseleave', () => {
                line.style.stroke = 'rgba(255, 255, 255, 0.1)';
            });

            mindMap.appendChild(node);
        });
    }

    // --- My Taste Mode ---
    const digDeepBtn = document.getElementById('digDeepBtn');
    digDeepBtn.addEventListener('click', async () => {
        // Fetch liked gems first
        try {
            digDeepBtn.innerText = "Analyzing Gems...";
            const res = await fetch(`${API_BASE}/liked`);
            const likedTracks = await res.json();

            if (likedTracks.length < 3) {
                alert("You need at least 3 gems to dig deeper! Go like some songs first.");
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
            resultsSection.classList.add('visible');
            renderProfile(data.profile);
            renderRecommendations(data.recommendations);

            // Scroll to results
            resultsSection.scrollIntoView({ behavior: 'smooth' });

        } catch (e) {
            alert("Digging failed: " + e.message);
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

            const imgUrl = rec.image || rec.album_cover_url || 'https://via.placeholder.com/300/111/fff?text=No+Image';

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
                    const query = encodeURIComponent(`${rec.name} ${rec.artist} audio`);
                    window.open(`https://www.youtube.com/results?search_query=${query}`, '_blank');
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
            if (rec.preview_url) imageContainer.appendChild(overlay);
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
                const query = encodeURIComponent(`${title} ${artist} audio`);
                // Use a confirming interaction or just open? User asked for "system", likely auto.
                // But popups might be blocked. open() works best on click. 
                // Since this is async error, popup blocker might trigger.
                // Let's try window.open first, or alert then open.

                if (confirm(`Preview failed to load. Search "${title}" on YouTube?`)) {
                    window.open(`https://www.youtube.com/results?search_query=${query}`, '_blank');
                }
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
