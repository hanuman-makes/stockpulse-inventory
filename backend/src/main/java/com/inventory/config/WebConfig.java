package com.inventory.config;

import jakarta.servlet.RequestDispatcher;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import org.springframework.boot.autoconfigure.web.servlet.error.ErrorViewResolver;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.web.servlet.ModelAndView;
import org.springframework.web.servlet.config.annotation.ResourceHandlerRegistry;
import org.springframework.web.servlet.config.annotation.ViewControllerRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

/**
 * Serves static frontend assets cleanly when deployed as a single unified service
 * and routes browser 404 requests to the Radar Sweep 404 page while keeping /api JSON responses intact.
 */
@Configuration
public class WebConfig implements WebMvcConfigurer {

    @Override
    public void addResourceHandlers(ResourceHandlerRegistry registry) {
        registry.addResourceHandler("/**")
            .addResourceLocations("classpath:/static/", "file:./frontend/", "file:../frontend/");
    }

    @Override
    public void addViewControllers(ViewControllerRegistry registry) {
        registry.addViewController("/").setViewName("forward:/index.html");
    }

    @Bean
    public ErrorViewResolver radarNotFoundViewResolver() {
        return (HttpServletRequest request, HttpStatus status, Map<String, Object> model) -> {
            if (status == HttpStatus.NOT_FOUND) {
                Object origUri = request.getAttribute(RequestDispatcher.ERROR_REQUEST_URI);
                String path = origUri != null ? String.valueOf(origUri) : request.getRequestURI();
                if (path != null && !path.startsWith("/api")) {
                    return new ModelAndView("forward:/404.html", HttpStatus.NOT_FOUND);
                }
            }
            return null;
        };
    }
}
