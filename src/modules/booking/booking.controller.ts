import type { Request, Response } from 'express';
import type { AuthUser } from '../../types/express';
import { ApiError } from '../../utils/ApiError';
import type {
  CreateBookingInput,
  ProgressBookingInput,
} from './booking.schema';
import * as bookingService from './booking.service';

function getUser(req: Request): AuthUser {
  if (!req.user) {
    throw new ApiError(401, 'Unauthorized');
  }

  return req.user;
}

function getParam(req: Request, name: string): string {
  const value = req.params[name];
  return Array.isArray(value) ? (value[0] ?? '') : value;
}

export const createBooking = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const booking = await bookingService.createBooking(
    getUser(req),
    req.body as CreateBookingInput,
  );

  res.status(201).json({
    success: true,
    data: booking,
  });
};

export const listMyBookings = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const bookings = await bookingService.listCustomerBookings(getUser(req).id);

  res.status(200).json({
    success: true,
    data: bookings,
  });
};

export const getBookingById = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const booking = await bookingService.getBookingForActor(
    getUser(req),
    getParam(req, 'id'),
  );

  res.status(200).json({
    success: true,
    data: booking,
  });
};

export const cancelBooking = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const booking = await bookingService.cancelBooking(
    getUser(req).id,
    getParam(req, 'id'),
  );

  res.status(200).json({
    success: true,
    data: booking,
  });
};

export const listManagerBookings = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const bookings = await bookingService.listManagerBookings(getUser(req).id);

  res.status(200).json({
    success: true,
    data: bookings,
  });
};

export const acceptBooking = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const booking = await bookingService.acceptBooking(
    getUser(req).id,
    getParam(req, 'id'),
  );

  res.status(200).json({
    success: true,
    data: booking,
  });
};

export const rejectBooking = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const booking = await bookingService.rejectBooking(
    getUser(req).id,
    getParam(req, 'id'),
  );

  res.status(200).json({
    success: true,
    data: booking,
  });
};

export const listManagerEvents = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const events = await bookingService.listManagerEvents(getUser(req).id);

  res.status(200).json({
    success: true,
    data: events,
  });
};

export const progressBooking = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const booking = await bookingService.progressBooking(
    getUser(req).id,
    getParam(req, 'id'),
    req.body as ProgressBookingInput,
  );

  res.status(200).json({
    success: true,
    data: booking,
  });
};
