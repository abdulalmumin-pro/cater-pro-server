import type { Request, Response } from 'express';
import type { CreateCategoryInput, UpdateCategoryInput } from './category.schema';
import * as categoryService from './category.service';

function getCategoryId(req: Request): string {
  const id = req.params.id;
  return Array.isArray(id) ? (id[0] ?? '') : id;
}

export const listCategories = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  const categories = await categoryService.listCategories();

  res.status(200).json({
    success: true,
    data: categories,
  });
};

export const createCategory = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const category = await categoryService.createCategory(
    req.body as CreateCategoryInput,
  );

  res.status(201).json({
    success: true,
    data: category,
  });
};

export const updateCategory = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const category = await categoryService.updateCategory(
    getCategoryId(req),
    req.body as UpdateCategoryInput,
  );

  res.status(200).json({
    success: true,
    data: category,
  });
};

export const deleteCategory = async (
  req: Request,
  res: Response,
): Promise<void> => {
  await categoryService.deleteCategory(getCategoryId(req));

  res.status(200).json({
    success: true,
    message: 'Category deleted successfully',
  });
};
