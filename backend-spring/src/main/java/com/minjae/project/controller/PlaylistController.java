package com.minjae.project.controller;

import com.minjae.project.dto.Dto;
import com.minjae.project.service.PlaylistService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/playlist")
@RequiredArgsConstructor
@CrossOrigin(origins = "*")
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
}
