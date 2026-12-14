package com.inventory.service;

import com.inventory.dto.CategoryRequest;
import com.inventory.dto.CategoryResponse;
import com.inventory.entity.Category;
import com.inventory.exception.BadRequestException;
import com.inventory.exception.ResourceNotFoundException;
import com.inventory.repository.CategoryRepository;
import com.inventory.repository.ProductRepository;
import java.util.Comparator;
import java.util.List;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class CategoryService {

    private final CategoryRepository categoryRepository;
    private final ProductRepository productRepository;

    public CategoryService(CategoryRepository categoryRepository, ProductRepository productRepository) {
        this.categoryRepository = categoryRepository;
        this.productRepository = productRepository;
    }

    public List<CategoryResponse> getAllCategories() {
        return categoryRepository.findAll().stream()
            .sorted(Comparator.comparing(Category::getName, String.CASE_INSENSITIVE_ORDER))
            .map(this::toResponse)
            .toList();
    }

    @Transactional
    public CategoryResponse createCategory(CategoryRequest request) {
        String cleanName = request.name().trim();
        if (categoryRepository.existsByNameIgnoreCase(cleanName)) {
            throw new BadRequestException("Category already exists: " + cleanName);
        }
        Category category = new Category(cleanName, normalizeText(request.description()));
        return toResponse(categoryRepository.save(category));
    }

    @Transactional
    public CategoryResponse updateCategory(Long id, CategoryRequest request) {
        Category category = findEntityById(id);
        String cleanName = request.name().trim();
        categoryRepository.findByNameIgnoreCase(cleanName)
            .filter(existing -> !existing.getId().equals(id))
            .ifPresent(existing -> {
                throw new BadRequestException("Category already exists: " + cleanName);
            });

        category.setName(cleanName);
        category.setDescription(normalizeText(request.description()));
        return toResponse(categoryRepository.save(category));
    }

    @Transactional
    public void deleteCategory(Long id) {
        Category category = findEntityById(id);
        if (productRepository.existsByCategoryId(id)) {
            throw new BadRequestException("Cannot delete category '" + category.getName() + "' because it has products.");
        }
        categoryRepository.delete(category);
    }

    public Category findEntityById(Long id) {
        return categoryRepository.findById(id)
            .orElseThrow(() -> new ResourceNotFoundException("Category not found with id: " + id));
    }

    private CategoryResponse toResponse(Category category) {
        long count = productRepository.countByCategoryIdAndActiveTrue(category.getId());
        return new CategoryResponse(category.getId(), category.getName(), category.getDescription(), count);
    }

    private String normalizeText(String value) {
        return value == null ? null : value.trim();
    }
}
