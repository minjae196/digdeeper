package com.minjae.project.service;

import com.minjae.project.domain.Feedback;
import com.minjae.project.domain.User;
import com.minjae.project.dto.Dto;
import com.minjae.project.repository.FeedbackRepository;
import com.minjae.project.repository.UserRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.reactive.function.client.WebClient;

import java.util.List;

@Service
public class RecommendationService {

    private final WebClient webClient;
    private final FeedbackRepository feedbackRepository;
    private final UserRepository userRepository;

    public RecommendationService(WebClient.Builder webClientBuilder,
            @Value("${ml-server.url}") String mlServerUrl,
            FeedbackRepository feedbackRepository,
            UserRepository userRepository) {
        this.webClient = webClientBuilder.baseUrl(mlServerUrl).build();
        this.feedbackRepository = feedbackRepository;
        this.userRepository = userRepository;
    }

    public List<Dto.RecommendationResponse> getRecommendations(Dto.RecommendRequest request) {
        // Call Python ML Server
        try {
            Dto.PyRecommendResponse response = webClient.post()
                    .uri("/recommendations")
                    .bodyValue(request)
                    .retrieve()
                    .bodyToMono(Dto.PyRecommendResponse.class)
                    .timeout(java.time.Duration.ofSeconds(5))
                    .block(); // Blocking for simplicity in this stage

            return response != null ? response.getRecommendations() : List.of();
        } catch (Exception e) {
            System.err.println("Error calling ML Server: " + e.getMessage());
            return List.of();
        }
    }

    public void saveFeedback(Dto.FeedbackRequest request) {
        // 1. Send feedback to Python ML Server (to update Bandit Model)
        try {
            webClient.post()
                    .uri("/feedback")
                    .bodyValue(request)
                    .retrieve()
                    .bodyToMono(Void.class)
                    .timeout(java.time.Duration.ofSeconds(5))
                    .block();
        } catch (Exception e) {
            System.err.println("Error sending feedback to ML Server: " + e.getMessage());
            // Proceed to save to DB anyway
        }

        // 2. Save feedback to Spring DB (Persistence)
        // For demo, we create a default user if not exists
        User user = userRepository.findAll().stream().findFirst()
                .orElseGet(() -> userRepository.save(new User("default_user")));

        Feedback feedback = new Feedback();
        feedback.setUser(user);
        feedback.setTrackId(request.getTrackId());
        feedback.setTrackName(request.getTrackName());
        feedback.setArtistName(request.getArtistName());
        feedback.setAlbumCoverUrl(request.getAlbumCoverUrl()); // Need to add this field to Entity if missing, or just
                                                               // ignore if implementation is partial.
        // Checking Feedback entity: It likely has track/artist name. Album cover might
        // be missing.
        feedback.setRating((double) request.getRating());

        feedbackRepository.save(feedback);
    }

    public List<Dto.LikedTrackResponse> getLikedTracks() {
        // For demo, default user
        User user = userRepository.findAll().stream().findFirst()
                .orElseGet(() -> userRepository.save(new User("default_user")));

        return feedbackRepository.findByUserAndRatingGreaterThanEqual(user, 3.0).stream()
                .map(f -> new Dto.LikedTrackResponse(
                        f.getTrackId(),
                        f.getTrackName(),
                        f.getArtistName(),
                        f.getAlbumCoverUrl(),
                        f.getRating()))
                .toList();
    }
}
