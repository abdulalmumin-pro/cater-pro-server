import type { Request, Response } from 'express';
import { env } from '../../config/env';
import type { AuthUser } from '../../types/express';
import { ApiError } from '../../utils/ApiError';
import type {
  InitiatePaymentInput,
  VerifyPaymentInput,
} from './payment.schema';
import * as paymentService from './payment.service';

const CALLBACK_OUTCOMES = new Set(['success', 'fail', 'cancel', 'ipn']);

function getCallbackBaseUrl(req: Request): string {
  if (env.serverUrl) return env.serverUrl;

  const host = req.get('host')?.trim();
  return host ? `${req.protocol}://${host}` : '';
}

function readCallbackField(
  req: Request,
  source: Record<string, unknown>,
  key: string,
): string {
  const fromSource = source[key];
  if (typeof fromSource === 'string' && fromSource.trim()) {
    return fromSource.trim();
  }

  const fromQuery = req.query[key];
  if (typeof fromQuery === 'string' && fromQuery.trim()) {
    return fromQuery.trim();
  }

  return '';
}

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
    getUser(req),
    req.body as InitiatePaymentInput,
    getCallbackBaseUrl(req),
  );

  res.status(201).json({
    success: true,
    data: payment,
  });
};

export const handlePaymentCallback = async (
  req: Request,
  res: Response,
): Promise<void> => {
  const rawOutcome = req.params.outcome;
  const outcome = typeof rawOutcome === 'string' ? rawOutcome.toLowerCase() : '';

  if (!CALLBACK_OUTCOMES.has(outcome)) {
    throw new ApiError(404, 'Payment callback not found');
  }

  const body =
    req.body && typeof req.body === 'object' && !Array.isArray(req.body)
      ? (req.body as Record<string, unknown>)
      : {};
  const transactionId = readCallbackField(req, body, 'tran_id');

  if (outcome === 'ipn') {
    if (!transactionId) {
      res.status(400).json({
        success: false,
        message: 'Missing transaction id',
      });
      return;
    }

    try {
      const payment = await paymentService.verifyPaymentByTransactionId(
        transactionId,
        { ...body, transactionId } as VerifyPaymentInput,
      );
      res.status(200).json({
        success: true,
        data: {
          transactionId: payment.transactionId,
          status: payment.status,
        },
      });
    } catch (error) {
      console.error('Payment IPN handling failed:', error);
      res.status(500).json({
        success: false,
        message: 'Payment IPN could not be processed',
      });
    }
    return;
  }

  const target = new URL(`${env.clientUrl}/payment/${outcome}`);
  if (transactionId) {
    target.searchParams.set('transactionId', transactionId);
    try {
      await paymentService.verifyPaymentByTransactionId(
        transactionId,
        { ...body, transactionId } as VerifyPaymentInput,
      );
    } catch (error) {
      // The client result page retries verification for this transactionId.
      console.error('Payment callback verification failed:', error);
    }
  }

  res.redirect(302, target.toString());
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
