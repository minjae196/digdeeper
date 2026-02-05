package com.minjae.project.controller;

import com.minjae.project.dto.Dto;
import com.minjae.project.service.PlaylistService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/playlist")
@RequiredArgsConstructor
@CrossOrigin(origins = {
        "http://localhost:3000",
        "http://127.0.0.1:3000"
})
public class PlaylistController {

    private final PlaylistService playlistService;
    private final com.minjae.project.service.RecommendationService recommendationService;

    @PostMapping("/apple-music")
    public Dto.PlaylistResponse importAppleMusic(@RequestBody Dto.ImportRequest request) {
        return playlistService.importAppleMusic(request);
    }

    @PostMapping("/youtube-music")
    public Dto.PlaylistResponse importYoutubeMusic(@RequestBody Dto.ImportRequest request) {
        return playlistService.importYoutubeMusic(request);
    }

    @PostMapping("/spotify")
    public Dto.PlaylistResponse importSpotify(@RequestBody Dto.ImportRequest request) {
        return playlistService.importSpotify(request);
    }

    @PostMapping("/analyze")
    public Dto.AnalyzeResponse analyzeAndRecommend(@RequestBody Dto.AnalyzeRequest request) {
        return playlistService.analyzeAndRecommend(request);
    }

    @PostMapping("/feedback")
    public void sendFeedback(@RequestBody Dto.FeedbackRequest request) {
        // Use RecommendationService to save to DB + ML
        recommendationService.saveFeedback(request);
    }

    @GetMapping("/liked")
    public java.util.List<Dto.LikedTrackResponse> getLikedTracks() {
        return recommendationService.getLikedTracks();
    }

    // Dig Operation Proxy Endpoints
    @PostMapping("/dig/artist/recommend")
    public Dto.DigResponse digArtistRecommend(@RequestBody Dto.DigArtistRequest request) {
        return playlistService.digArtistRecommend(request);
    }

    @GetMapping("/dig/track/search")
    public Object digTrackSearch(@RequestParam String q, @RequestParam(required = false) String artist) {
        return playlistService.digTrackSearch(q, artist);
    }

    @PostMapping("/dig/track/recommend")
    public Object digTrackRecommend(@RequestBody Dto.DigTrackRecommendRequest request) {
        return playlistService.digTrackRecommend(request);
    }

    @GetMapping("/dig/genre/map")
    public Dto.GenreMapResponse digGenreMap(@RequestParam String genre, @RequestParam(required = false) String user) {
        return playlistService.digGenreMap(genre, user);
    }

    @PostMapping("/dig/genre/tracks")
    public Object digGenreTracks(@RequestBody Dto.DigGenreTracksRequest request,
            @RequestParam(required = false) String user) {
        return playlistService.digGenreTracks(request, user);
    }

    @GetMapping("/dig/youtube_video")
    public Dto.YouTubeVideoResponse digYouTubeVideo(@RequestParam String query) {
        return playlistService.digYouTubeVideo(query);
    }

    @PostMapping("/analyze-and-recommend")
    public Dto.AnalyzeResponse analyzeAndRecommendWithExclusions(@RequestBody Dto.AnalyzeAndRecommendRequest request,
            @RequestParam(required = false) String user) {
        return playlistService.analyzeAndRecommendWithExclusions(request, user);
    }
}
