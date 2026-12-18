import type { Request, Response } from 'express';
import { ApiError } from '../../utils/ApiError';
import type {
  CreateMenuItemInput,
  CreatePackageInput,
  UpdateMenuItemInput,
  UpdatePackageInput,
} from './package.schema';
import * as packageService from './package.service';

function getParam(req: Request, name: string): string {
  const value = req.params[name];
  return Array.isArray(value) ? (value[0] ?? '') : value;
}

function getManagerId(req: Request): string {
  if (!req.user) {
    throw new ApiError(401, 'Unauthorized');
  }

  return req.user.id;
}

export const listPublicPackages = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const result = await packageService.listPublicPackages(req.query);

  res.status(200).json({
    success: true,
    ...result,
  });
};

export const listFeaturedPackages = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  const packages = await packageService.listFeaturedPackages();

  res.status(200).json({
    success: true,
    data: packages,
  });
};

export const getPublicPackage = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const pkg = await packageService.getPublicPackage(getParam(req, 'id'));

  res.status(200).json({
    success: true,
    data: pkg,
  });
};

export const createPackage = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const pkg = await packageService.createPackage(
    getManagerId(req),
    req.body as CreatePackageInput,
  );

  res.status(201).json({
    success: true,
    data: pkg,
  });
};

export const listOwnedPackages = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const packages = await packageService.listOwnedPackages(getManagerId(req));

  res.status(200).json({
    success: true,
    data: packages,
  });
};

export const getOwnedPackage = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const pkg = await packageService.getOwnedPackage(
    getManagerId(req),
    getParam(req, 'id'),
  );

  res.status(200).json({
    success: true,
    data: pkg,
  });
};

export const updateOwnedPackage = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const pkg = await packageService.updateOwnedPackage(
    getManagerId(req),
    getParam(req, 'id'),
    req.body as UpdatePackageInput,
  );

  res.status(200).json({
    success: true,
    data: pkg,
  });
};

export const deleteOwnedPackage = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const result = await packageService.deleteOwnedPackage(
    getManagerId(req),
    getParam(req, 'id'),
  );

  res.status(200).json({
    success: true,
    message: result.softDeleted
      ? 'Package has bookings and was deactivated'
      : 'Package deleted successfully',
    data: result,
  });
};

export const addMenuItem = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const pkg = await packageService.addMenuItem(
    getManagerId(req),
    getParam(req, 'id'),
    req.body as CreateMenuItemInput,
  );

  res.status(201).json({
    success: true,
    data: pkg,
  });
};

export const updateMenuItem = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const pkg = await packageService.updateMenuItem(
    getManagerId(req),
    getParam(req, 'id'),
    getParam(req, 'menuItemId'),
    req.body as UpdateMenuItemInput,
  );

  res.status(200).json({
    success: true,
    data: pkg,
  });
};

export const removeMenuItem = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const pkg = await packageService.removeMenuItem(
    getManagerId(req),
    getParam(req, 'id'),
    getParam(req, 'menuItemId'),
  );

  res.status(200).json({
    success: true,
    data: pkg,
  });
};
