package com.kanban.kanban_api.config;

import io.lettuce.core.ClientOptions;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

class RedisConfigTest {

    private final RedisConfig redisConfig = new RedisConfig();

    @Test
    void lettuceClientOptionsShouldKeepAutoReconnectAndRejectCommandsWhenDisconnected() {
        ClientOptions.Builder builder = ClientOptions.builder();
        redisConfig.lettuceClientOptionsBuilderCustomizer().customize(builder);
        ClientOptions options = builder.build();

        assertThat(options.isAutoReconnect()).isTrue();
        assertThat(options.getDisconnectedBehavior()).isEqualTo(ClientOptions.DisconnectedBehavior.REJECT_COMMANDS);
    }
}
