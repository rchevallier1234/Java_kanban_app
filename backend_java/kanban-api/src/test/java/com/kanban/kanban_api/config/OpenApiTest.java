package com.kanban.kanban_api.config;

import com.kanban.kanban_api.controller.AuthController;
import com.kanban.kanban_api.controller.ColumnController;
import com.kanban.kanban_api.controller.ProfileController;
import com.kanban.kanban_api.controller.ProjectController;
import com.kanban.kanban_api.controller.TaskController;
import com.kanban.kanban_api.exception.GlobalExceptionHandler;
import com.kanban.kanban_api.repository.UserRepository;
import com.kanban.kanban_api.service.AuthService;
import com.kanban.kanban_api.service.ColumnService;
import com.kanban.kanban_api.service.ProfileService;
import com.kanban.kanban_api.service.ProjectService;
import com.kanban.kanban_api.service.TaskService;
import com.kanban.kanban_api.service.TokenService;
import org.junit.jupiter.api.Test;
import org.springdoc.core.configuration.SpringDocConfiguration;
import org.springdoc.core.properties.SpringDocConfigProperties;
import org.springdoc.core.properties.SwaggerUiConfigProperties;
import org.springdoc.core.properties.SwaggerUiOAuthProperties;
import org.springdoc.webmvc.core.configuration.SpringDocWebMvcConfiguration;
import org.springdoc.webmvc.ui.SwaggerConfig;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.ImportAutoConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest({AuthController.class, ProfileController.class, ProjectController.class, TaskController.class, ColumnController.class})
@Import({SecurityConfig.class, OpenApiConfig.class, GlobalExceptionHandler.class})
@ImportAutoConfiguration({
        SpringDocConfiguration.class,
        SpringDocConfigProperties.class,
        SpringDocWebMvcConfiguration.class,
        SwaggerConfig.class,
        SwaggerUiConfigProperties.class,
        SwaggerUiOAuthProperties.class
})
class OpenApiTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private AuthService authService;

    @MockitoBean
    private ProfileService profileService;

    @MockitoBean
    private ProjectService projectService;

    @MockitoBean
    private TaskService taskService;

    @MockitoBean
    private ColumnService columnService;

    @MockitoBean
    private TokenService tokenService;

    @MockitoBean
    private UserRepository userRepository;

    @Test
    void openApiSpecShouldBePublicAndDocumentAuthEndpoints() throws Exception {
        mockMvc.perform(get("/v3/api-docs"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.info.title").value("Kanban API"))
                .andExpect(jsonPath("$.components.securitySchemes.cookieAuth.type").value("apiKey"))
                .andExpect(jsonPath("$.components.securitySchemes.cookieAuth.in").value("cookie"))
                .andExpect(jsonPath("$.components.securitySchemes.cookieAuth.name").value("access_token"))
                .andExpect(jsonPath("$.paths['/api/auth/register'].post").exists())
                .andExpect(jsonPath("$.paths['/api/auth/register'].post.security").isEmpty())
                .andExpect(jsonPath("$.paths['/api/auth/login'].post").exists())
                .andExpect(jsonPath("$.paths['/api/auth/login'].post.security").isEmpty())
                .andExpect(jsonPath("$.paths['/api/auth/logout'].post").exists())
                .andExpect(jsonPath("$.paths['/api/auth/logout'].post.security").isEmpty())
                .andExpect(jsonPath("$.paths['/api/auth/logout'].post.parameters").doesNotExist())
                .andExpect(jsonPath("$.paths['/api/auth/me'].get").exists())
                .andExpect(jsonPath("$.paths['/api/auth/me'].get.parameters").doesNotExist())
                .andExpect(jsonPath("$.paths['/api/profile'].get").exists())
                .andExpect(jsonPath("$.paths['/api/profile'].get.parameters").doesNotExist())
                .andExpect(jsonPath("$.paths['/api/profile'].patch").exists())
                .andExpect(jsonPath("$.paths['/api/profile'].delete").exists())
                .andExpect(jsonPath("$.paths['/api/profile/password'].patch").exists())
                .andExpect(jsonPath("$.paths['/api/profile/export'].get").exists())
                .andExpect(jsonPath("$.paths['/api/projects'].get").exists())
                .andExpect(jsonPath("$.paths['/api/projects'].post").exists())
                .andExpect(jsonPath("$.paths['/api/projects/{id}'].get").exists())
                .andExpect(jsonPath("$.paths['/api/projects/{projectId}/tasks'].post").exists())
                .andExpect(jsonPath("$.paths['/api/tasks/{id}'].patch").exists())
                .andExpect(jsonPath("$.paths['/api/tasks/{id}'].delete").exists())
                .andExpect(jsonPath("$.paths['/api/tasks/{id}/status'].patch").exists())
                .andExpect(jsonPath("$.paths['/api/projects/{projectId}/columns'].post").exists())
                .andExpect(jsonPath("$.paths['/api/projects/{projectId}/columns/reorder'].patch").exists())
                .andExpect(jsonPath("$.paths['/api/columns/{id}'].patch").exists())
                .andExpect(jsonPath("$.paths['/api/columns/{id}'].delete").exists())
                .andExpect(jsonPath("$.components.schemas.RenameColumnRequest.properties.name.maxLength").value(255))
                .andExpect(jsonPath("$.components.schemas.RenameColumnRequest.properties.unknownFields").doesNotExist())
                .andExpect(jsonPath("$.components.schemas.UpdateTaskRequest.properties.title.maxLength").value(255))
                .andExpect(jsonPath("$.components.schemas.UpdateTaskRequest.properties.description.maxLength").value(2000))
                .andExpect(jsonPath("$.components.schemas.UpdateTaskRequest.properties.priority").exists())
                .andExpect(jsonPath("$.components.schemas.UpdateTaskRequest.properties.dueDate.format").value("date-time"))
                .andExpect(jsonPath("$.components.schemas.UpdateTaskRequest.properties.assignedTo.format").value("uuid"))
                .andExpect(jsonPath("$.components.schemas.UpdateTaskRequest.properties.titlePresent").doesNotExist())
                .andExpect(jsonPath("$.components.schemas.UpdateTaskRequest.properties.unknownFields").doesNotExist())
                .andExpect(jsonPath("$.components.schemas.UpdateTaskRequest.properties.atLeastOneFieldPresent").doesNotExist())
                .andExpect(jsonPath("$.components.schemas.UpdateTaskRequest.properties.titleValidWhenPresent").doesNotExist())
                .andExpect(jsonPath("$.components.schemas.UpdateTaskStatusRequest.properties.columnId").exists());
    }

    @Test
    void swaggerUiShouldBePublic() throws Exception {
        mockMvc.perform(get("/swagger-ui.html"))
                .andExpect(status().is3xxRedirection());

        mockMvc.perform(get("/swagger-ui/index.html"))
                .andExpect(status().isOk());
    }
}
