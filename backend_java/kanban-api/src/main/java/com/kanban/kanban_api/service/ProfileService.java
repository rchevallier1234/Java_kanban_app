package com.kanban.kanban_api.service;

import com.kanban.kanban_api.exception.DatabaseExceptionUtils;
import com.kanban.kanban_api.exception.EmailAlreadyExistsException;
import com.kanban.kanban_api.exception.InvalidPasswordException;
import com.kanban.kanban_api.exception.UserNotFoundException;
import com.kanban.kanban_api.mapper.ProfileMapper;
import com.kanban.kanban_api.model.dto.ChangePasswordRequest;
import com.kanban.kanban_api.model.dto.DeleteAccountRequest;
import com.kanban.kanban_api.model.dto.ProfileExportResponse;
import com.kanban.kanban_api.model.dto.ProfileResponse;
import com.kanban.kanban_api.model.dto.UpdateProfileRequest;
import com.kanban.kanban_api.model.entity.User;
import com.kanban.kanban_api.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
public class ProfileService {

    private static final int MAX_BCRYPT_PASSWORD_BYTES = 72;
    private static final String EMAIL_ALREADY_USED_MESSAGE = "This email address is already used";

    private static final Logger log = LoggerFactory.getLogger(ProfileService.class);

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final TokenService tokenService;
    private final ProfileMapper profileMapper;
    private final ProjectService projectService;

    public ProfileService(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            TokenService tokenService,
            ProfileMapper profileMapper,
            ProjectService projectService
    ) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.tokenService = tokenService;
        this.profileMapper = profileMapper;
        this.projectService = projectService;
    }

    @Transactional(readOnly = true)
    public ProfileResponse getProfile(UUID userId) {
        User user = findUserOrThrow(userId);
        return profileMapper.toProfileResponse(user);
    }

    @Transactional
    public ProfileResponse updateProfile(UUID userId, UpdateProfileRequest request) {
        User user = findUserOrThrow(userId);
        String normalizedEmail = normalizeEmail(request.email());

        if (userRepository.existsByEmailAndIdNot(normalizedEmail, userId)) {
            throw new EmailAlreadyExistsException(EMAIL_ALREADY_USED_MESSAGE);
        }

        user.setEmail(normalizedEmail);
        user.setDisplayName(request.displayName());

        try {
            User updatedUser = userRepository.saveAndFlush(user);
            log.info("User profile updated: userId={}", userId);
            return profileMapper.toProfileResponse(updatedUser);
        } catch (DataIntegrityViolationException ex) {
            if (DatabaseExceptionUtils.isEmailUniqueViolation(ex)) {
                throw new EmailAlreadyExistsException(EMAIL_ALREADY_USED_MESSAGE);
            }
            throw ex;
        }
    }

    @Transactional
    public String changePassword(UUID userId, ChangePasswordRequest request) {
        User user = findUserOrThrow(userId);

        if (!matchesPassword(request.currentPassword(), user.getPasswordHash())) {
            throw new InvalidPasswordException("Current password is incorrect");
        }

        user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        user.incrementTokenVersion();
        User updatedUser = userRepository.saveAndFlush(user);
        log.info("User password changed: userId={}", userId);
        return tokenService.createAccessToken(updatedUser);
    }

    @Transactional(readOnly = true)
    public ProfileExportResponse exportUserData(UUID userId) {
        User user = findUserOrThrow(userId);
        return profileMapper.toProfileExportResponse(
                user,
                Instant.now(),
                projectService.getProjectsWithDetails(userId)
        );
    }

    @Transactional
    public void deleteAccount(UUID userId, DeleteAccountRequest request) {
        User user = findUserOrThrow(userId);

        if (!matchesPassword(request.password(), user.getPasswordHash())) {
            throw new InvalidPasswordException("Password is incorrect");
        }

        userRepository.delete(user);
        userRepository.flush();
        log.info("User account deleted: userId={}", userId);
    }

    private boolean matchesPassword(String rawPassword, String passwordHash) {
        if (rawPassword.getBytes(StandardCharsets.UTF_8).length > MAX_BCRYPT_PASSWORD_BYTES) {
            return false;
        }
        return passwordEncoder.matches(rawPassword, passwordHash);
    }

    private User findUserOrThrow(UUID userId) {
        return userRepository.findById(userId)
                .orElseThrow(UserNotFoundException::new);
    }

    private String normalizeEmail(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }
}
