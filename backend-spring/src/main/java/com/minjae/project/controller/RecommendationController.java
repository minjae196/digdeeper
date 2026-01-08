package com.minjae.project.controller;

import com.minjae.project.dto.Dto;
import com.minjae.project.service.RecommendationService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api")
@RequiredArgsConstructor
@CrossOrigin(origins = "*") // Allow Frontend requests
public class RecommendationController {

    private final RecommendationService recommendationService;

    @PostMapping("/recommend")
    public List<Dto.RecommendationResponse> getRecommendations(@RequestBody Dto.RecommendRequest request) {
        return recommendationService.getRecommendations(request);
    }

    @PostMapping("/feedback")
    public String submitFeedback(@RequestBody Dto.FeedbackRequest request) {
        recommendationService.saveFeedback(request);
        return "Feedback saved successfully";
    }
}
