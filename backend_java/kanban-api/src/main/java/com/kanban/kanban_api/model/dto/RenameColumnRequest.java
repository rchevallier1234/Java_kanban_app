package com.kanban.kanban_api.model.dto;

import com.fasterxml.jackson.annotation.JsonAnySetter;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.kanban.kanban_api.exception.InvalidColumnException;
import io.swagger.v3.oas.annotations.Hidden;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

@JsonIgnoreProperties(ignoreUnknown = false)
@Schema(description = "Column rename payload. Only name can be updated.")
public record RenameColumnRequest(
        @NotBlank(message = "Column name is required and must be non-empty")
        @Size(max = 255, message = "Column name must not exceed 255 characters")
        @Schema(minLength = 1, maxLength = 255, example = "Done & Verified")
        String name
) {
    public RenameColumnRequest {
        name = name != null ? name.trim() : null;
    }

    @JsonAnySetter
    @Hidden
    public void rejectUnknownField(String fieldName, Object value) {
        throw new InvalidColumnException("Only name can be updated");
    }
}
