package com.inventory.dto;

public record CategoryResponse(
    Long id,
    String name,
    String description,
    long productCount
) {}
