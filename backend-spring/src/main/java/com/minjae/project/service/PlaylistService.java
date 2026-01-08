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
                .timeout(java.time.Duration.ofSeconds(30))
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
}
