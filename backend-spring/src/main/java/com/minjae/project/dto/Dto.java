package com.minjae.project.dto;

import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.AllArgsConstructor;
import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;

public class Dto {

    @Data
    @NoArgsConstructor
    public static class RecommendRequest {
        private String trackName;
        private String artistName;
        private int numRecommendations = 12;
    }

    @Data
    @NoArgsConstructor
    public static class RecommendationResponse {
        private String id; // Spotify ID
        private String name;
        private String artist;

        @com.fasterxml.jackson.annotation.JsonProperty("preview_url")
        private String previewUrl;

        @com.fasterxml.jackson.annotation.JsonProperty("album_cover_url")
        private String albumCoverUrl;

        private Double score;
    }

    @Data
    @AllArgsConstructor
    @NoArgsConstructor
    public static class FeedbackRequest {
        @JsonProperty("track_id")
        private String trackId;
        private int rating; // 1-5
        private String trackName;
        private String artistName;
        private String albumCoverUrl;
    }

    @Data
    @NoArgsConstructor
    public static class PyRecommendResponse {
        private List<RecommendationResponse> recommendations;
    }

    @Data
    @NoArgsConstructor
    public static class ImportRequest {
        private String url;
    }

    @Data
    @NoArgsConstructor
    public static class TrackDto {
        private String name;
        private String artist;
        private String album;
    }

    @Data
    @NoArgsConstructor
    public static class PlaylistResponse {
        private int count;
        private List<TrackDto> tracks;
    }

    @Data
    @NoArgsConstructor
    public static class AnalyzeRequest {
        private List<TrackDto> tracks;
    }

    @Data
    @NoArgsConstructor
    public static class AnalyzeResponse {
        private Object profile; // Can range from simple Map to complex object
        private List<RecommendationResponse> recommendations;
    }

    @Data
    @AllArgsConstructor
    @NoArgsConstructor
    public static class LikedTrackResponse {
        private String trackId;
        private String name;
        private String artist;
        private String albumCoverUrl;
        private Double rating;
    }
}
