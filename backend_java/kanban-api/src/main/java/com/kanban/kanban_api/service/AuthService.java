package com.kanban.kanban_api.service;

import com.kanban.kanban_api.exception.DatabaseExceptionUtils;
import com.kanban.kanban_api.exception.EmailAlreadyExistsException;
import com.kanban.kanban_api.mapper.AuthMapper;
import com.kanban.kanban_api.model.dto.LoginRequest;
import com.kanban.kanban_api.model.dto.RegisterRequest;
import com.kanban.kanban_api.model.dto.LoginResponse;
import com.kanban.kanban_api.model.dto.RegisterResponse;
import com.kanban.kanban_api.model.entity.User;
import com.kanban.kanban_api.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.UUID;

@Service
public class AuthService {

    private static final int MAX_BCRYPT_PASSWORD_BYTES = 72;
    private static final Logger log = LoggerFactory.getLogger(AuthService.class);

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final TokenService tokenService;
    private final AuthMapper authMapper;
    private final String dummyPasswordHash;

    public AuthService(
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            TokenService tokenService,
            AuthMapper authMapper
    ) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.tokenService = tokenService;
        this.authMapper = authMapper;
        this.dummyPasswordHash = passwordEncoder.encode("dummy-password-for-timing-equalization");
    }

    @Transactional
    public RegisterResponse registerUser(RegisterRequest request) {
        String normalizedEmail = normalizeEmail(request.email());

        if (userRepository.existsByEmail(normalizedEmail)) {
            throw new EmailAlreadyExistsException();
        }

        String passwordHash = passwordEncoder.encode(request.password());
        User user = new User(normalizedEmail, passwordHash);

        try {
            User savedUser = userRepository.saveAndFlush(user);
            log.info("User registered: userId={}", savedUser.getId());
            return authMapper.toRegisterResponse(savedUser);
        } catch (DataIntegrityViolationException ex) {
            if (DatabaseExceptionUtils.isEmailUniqueViolation(ex)) {
                throw new EmailAlreadyExistsException();
            }
            throw ex;
        }
    }

    @Transactional(readOnly = true)
    public LoginResult loginUser(LoginRequest request) {
        String normalizedEmail = normalizeEmail(request.email());
        User user = userRepository.findByEmail(normalizedEmail).orElse(null);

        if (user == null) {
            passwordEncoder.matches(request.password(), dummyPasswordHash);
            throw new BadCredentialsException("Invalid email or password");
        }

        boolean passwordTooLong = request.password().getBytes(StandardCharsets.UTF_8).length > MAX_BCRYPT_PASSWORD_BYTES;
        boolean passwordMatches = passwordEncoder.matches(request.password(), user.getPasswordHash());
        if (passwordTooLong || !passwordMatches) {
            throw new BadCredentialsException("Invalid email or password");
        }

        String accessToken = tokenService.createAccessToken(user);
        log.info("User logged in: userId={}", user.getId());

        return new LoginResult(authMapper.toLoginResponse(user), accessToken);
    }

    @Transactional
    public void logoutUser(UUID userId) {
        if (userId == null) {
            return;
        }
        int updatedRows = userRepository.incrementTokenVersionById(userId);
        if (updatedRows > 0) {
            log.info("User logged out: userId={}", userId);
        }
    }

    private String normalizeEmail(String email) {
        return email.trim().toLowerCase(Locale.ROOT);
    }

    public record LoginResult(LoginResponse response, String accessToken) {}
}
