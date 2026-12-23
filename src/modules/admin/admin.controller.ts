import type { Request, Response } from 'express';
import type { ZodTypeAny, z } from 'zod';
import { ApiError } from '../../utils/ApiError';
import * as adminService from './admin.service';
import {
  listAdminBookingsQuerySchema,
  listAdminPackagesQuerySchema,
  listCustomersQuerySchema,
  listManagerBookingsQuerySchema,
  listManagerPackagesQuerySchema,
  listManagersQuerySchema,
  type AdminPackageVisibilityInput,
  type AuthorizeManagerInput,
  type UpdateCustomerRoleInput,
  type UpdateManagerStatusInput,
} from './admin.schema';

function getParam(req: Request, name: string): string {
  const value = req.params[name];
  return Array.isArray(value) ? value[0] ?? '' : value;
}

function getAdminId(req: Request): string {
  if (!req.user) {
    throw new ApiError(401, 'Unauthorized');
  }
  return req.user.id;
}

function parseQuery<TSchema extends ZodTypeAny>(
  schema: TSchema,
  query: unknown,
): z.infer<TSchema> {
  const result = schema.safeParse(query);
  if (!result.success) {
    const message = result.error.issues
      .map((issue) => {
        const path = issue.path.join('.');
        return path ? `${path}: ${issue.message}` : issue.message;
      })
      .join(', ');
    throw new ApiError(400, message);
  }
  return result.data as z.infer<TSchema>;
}

export const listManagers = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const query = parseQuery(listManagersQuerySchema, req.query);
  const result = await adminService.listManagers(query);
  res.status(200).json({ success: true, ...result });
};

export const getManagerDetails = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const manager = await adminService.getManagerDetails(getParam(req, 'id'));
  res.status(200).json({ success: true, data: manager });
};

export const authorizeManager = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const result = await adminService.authorizeManager(
    getAdminId(req),
    req.body as AuthorizeManagerInput,
  );
  res.status(result.created ? 201 : 200).json({
    success: true,
    message: result.created
      ? 'Manager authorized successfully.'
      : 'User is already authorized as a manager.',
    data: result.manager,
  });
};

export const updateManagerStatus = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const updated = await adminService.updateManagerStatus(
    getParam(req, 'id'),
    req.body as UpdateManagerStatusInput,
  );
  res.status(200).json({
    success: true,
    message: updated.isActive
      ? 'Manager activated successfully.'
      : 'Manager deactivated successfully.',
    data: updated,
  });
};

export const listManagerPackages = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const query = parseQuery(listManagerPackagesQuerySchema, req.query);
  const result = await adminService.listManagerPackages(
    getParam(req, 'id'),
    query,
  );
  res.status(200).json({ success: true, ...result });
};

export const listManagerBookings = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const query = parseQuery(listManagerBookingsQuerySchema, req.query);
  const result = await adminService.listManagerBookings(
    getParam(req, 'id'),
    query,
  );
  res.status(200).json({ success: true, ...result });
};

export const listCustomers = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const query = parseQuery(listCustomersQuerySchema, req.query);
  const result = await adminService.listCustomers(query);
  res.status(200).json({ success: true, ...result });
};

export const getCustomerDetails = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const customer = await adminService.getCustomerDetails(getParam(req, 'id'));
  res.status(200).json({ success: true, data: customer });
};

export const updateCustomerRole = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const result = await adminService.updateCustomerRole(
    getAdminId(req),
    getParam(req, 'id'),
    req.body as UpdateCustomerRoleInput,
  );
  res.status(200).json({
    success: true,
    message: `Role updated to ${result.role}.`,
    data: result,
  });
};

export const listAdminPackages = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const query = parseQuery(listAdminPackagesQuerySchema, req.query);
  const result = await adminService.listAdminPackages(query);
  res.status(200).json({ success: true, ...result });
};

export const getAdminPackage = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const pkg = await adminService.getAdminPackage(getParam(req, 'id'));
  res.status(200).json({ success: true, data: pkg });
};

export const updateAdminPackage = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const pkg = await adminService.updateAdminPackage(
    getParam(req, 'id'),
    req.body,
  );
  res.status(200).json({
    success: true,
    message: 'Package updated successfully.',
    data: pkg,
  });
};

export const deleteAdminPackage = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const result = await adminService.deleteAdminPackage(getParam(req, 'id'));
  res.status(200).json({
    success: true,
    message: result.softDeleted
      ? 'Package has bookings and was deactivated'
      : 'Package deleted successfully',
    data: result,
  });
};

export const toggleAdminPackageVisibility = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const pkg = await adminService.toggleAdminPackageVisibility(
    getParam(req, 'id'),
    req.body as AdminPackageVisibilityInput,
  );
  res.status(200).json({
    success: true,
    message: pkg.isActive
      ? 'Package is now visible in the catalog.'
      : 'Package hidden from customers.',
    data: pkg,
  });
};

export const listAdminBookings = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const query = parseQuery(listAdminBookingsQuerySchema, req.query);
  const result = await adminService.listAdminBookings(query);
  res.status(200).json({ success: true, ...result });
};

export const getAdminBookingDetails = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const booking = await adminService.getAdminBookingDetails(
    getParam(req, 'id'),
  );
  res.status(200).json({ success: true, data: booking });
};
