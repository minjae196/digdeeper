package com.minjae.project.service;

import com.minjae.project.dto.Dto;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.reactive.function.client.WebClient;

@Service
public class PlaylistService {

    private final WebClient webClient;

    public PlaylistService(WebClient.Builder webClientBuilder,
            @Value("${ml-server.url}") String mlServerUrl) {
        this.webClient = webClientBuilder.baseUrl(mlServerUrl).build();
    }

    public Dto.PlaylistResponse importAppleMusic(Dto.ImportRequest request) {
        return webClient.post()
                .uri("/import/apple-music-url")
                .bodyValue(request)
                .retrieve()
                .bodyToMono(Dto.PlaylistResponse.class)
                .timeout(java.time.Duration.ofSeconds(30)) // Playlist imports might take time
                .block();
    }

    public Dto.PlaylistResponse importYoutubeMusic(Dto.ImportRequest request) {
        return webClient.post()
                .uri("/import/youtube-music-url")
                .bodyValue(request)
                .retrieve()
                .bodyToMono(Dto.PlaylistResponse.class)
                .timeout(java.time.Duration.ofSeconds(30))
                .block();
    }

    public Dto.PlaylistResponse importSpotify(Dto.ImportRequest request) {
        return webClient.post()
                .uri("/import/spotify-url")
                .bodyValue(request)
                .retrieve()
                .bodyToMono(Dto.PlaylistResponse.class)
                .timeout(java.time.Duration.ofSeconds(30))
                .block();
    }

    public Dto.AnalyzeResponse analyzeAndRecommend(Dto.AnalyzeRequest request) {
        return webClient.post()
                .uri("/analyze-and-recommend")
                .bodyValue(request)
                .retrieve()
                .bodyToMono(Dto.AnalyzeResponse.class)
                .timeout(java.time.Duration.ofSeconds(120))
                .block();
    }

    public void sendFeedback(Dto.FeedbackRequest request) {
        webClient.post()
                .uri("/feedback")
                .bodyValue(request)
                .retrieve()
                .bodyToMono(Void.class)
                .block();
    }

    public Dto.DigResponse digArtistRecommend(Dto.DigArtistRequest request) {
        return webClient.post()
                .uri("/dig/artist/recommend")
                .bodyValue(request)
                .retrieve()
                .bodyToMono(Dto.DigResponse.class)
                .timeout(java.time.Duration.ofSeconds(30))
                .block();
    }

    public Object digTrackSearch(String query, String artist) {
        String uri = "/dig/track/search?q=" + query;
        if (artist != null && !artist.isEmpty()) {
            uri += "&artist=" + artist;
        }
        return webClient.get()
                .uri(uri)
                .retrieve()
                .bodyToMono(Object.class)
                .timeout(java.time.Duration.ofSeconds(15))
                .block();
    }

    public Object digTrackRecommend(Dto.DigTrackRecommendRequest request) {
        return webClient.post()
                .uri("/dig/track/recommend")
                .bodyValue(request)
                .retrieve()
                .bodyToMono(Object.class)
                .timeout(java.time.Duration.ofSeconds(30))
                .block();
    }

    public Dto.GenreMapResponse digGenreMap(String genre, String user) {
        String uri = "/dig/genre/map?genre=" + genre;
        if (user != null && !user.isEmpty()) {
            uri += "&user=" + user;
        }
        return webClient.get()
                .uri(uri)
                .retrieve()
                .bodyToMono(Dto.GenreMapResponse.class)
                .timeout(java.time.Duration.ofSeconds(15))
                .block();
    }

    public Object digGenreTracks(Dto.DigGenreTracksRequest request, String user) {
        String uri = "/dig/genre/tracks";
        if (user != null && !user.isEmpty()) {
            uri += "?user=" + user;
        }
        return webClient.post()
                .uri(uri)
                .bodyValue(request)
                .retrieve()
                .bodyToMono(Object.class)
                .timeout(java.time.Duration.ofSeconds(30))
                .block();
    }

    public Dto.YouTubeVideoResponse digYouTubeVideo(String query) {
        return webClient.get()
                .uri("/dig/youtube_video?query=" + query)
                .retrieve()
                .bodyToMono(Dto.YouTubeVideoResponse.class)
                .timeout(java.time.Duration.ofSeconds(10))
                .block();
    }

    public Dto.AnalyzeResponse analyzeAndRecommendWithExclusions(Dto.AnalyzeAndRecommendRequest request, String user) {
        String uri = "/analyze-and-recommend";
        if (user != null && !user.isEmpty()) {
            uri += "?user=" + user;
        }
        return webClient.post()
                .uri(uri)
                .bodyValue(request)
                .retrieve()
                .bodyToMono(Dto.AnalyzeResponse.class)
                .timeout(java.time.Duration.ofSeconds(120))
                .block();
    }
}
