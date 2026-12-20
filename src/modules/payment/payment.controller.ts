import type { Request, Response } from 'express';
import type { AuthUser } from '../../types/express';
import { ApiError } from '../../utils/ApiError';
import type {
  InitiatePaymentInput,
  VerifyPaymentInput,
} from './payment.schema';
import * as paymentService from './payment.service';

function getUser(req: Request): AuthUser {
  if (!req.user) {
    throw new ApiError(401, 'Unauthorized');
  }

  return req.user;
}

export const initiatePayment = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const payment = await paymentService.initiatePayment(
    getUser(req).id,
    req.body as InitiatePaymentInput,
  );

  res.status(201).json({
    success: true,
    data: payment,
  });
};

export const verifyPayment = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const payment = await paymentService.verifyPayment(
    getUser(req).id,
    req.body as VerifyPaymentInput,
  );

  res.status(200).json({
    success: true,
    data: payment,
  });
};

export const listMyPayments = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const payments = await paymentService.listCustomerPayments(getUser(req).id);

  res.status(200).json({
    success: true,
    data: payments,
  });
};

export const listManagerPayments = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const payments = await paymentService.listManagerPayments(getUser(req).id);

  res.status(200).json({
    success: true,
    data: payments,
  });
};

export const listAllTransactions = async (
  _req: Request,
  res: Response,
): Promise<void> => {
  const payments = await paymentService.listAllTransactions();

  res.status(200).json({
    success: true,
    data: payments,
  });
};
