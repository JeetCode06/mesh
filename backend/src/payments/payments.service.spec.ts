import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { QueryFailedError } from 'typeorm';
import { PaymentsService } from './payments.service';
import { RegistrationStatus } from '../common/enums/registration-status.enum';

const razorpay = {
  orders: { create: jest.fn(), fetch: jest.fn() },
  payments: { fetch: jest.fn(), capture: jest.fn(), refund: jest.fn() },
};
jest.mock('razorpay', () => jest.fn().mockImplementation(() => razorpay));

const SECRET = 'secret-123';
const sign = (order: string, payment: string) =>
  crypto
    .createHmac('sha256', SECRET)
    .update(`${order}|${payment}`)
    .digest('hex');

function registration(over: Record<string, unknown> = {}) {
  return {
    id: 'reg-1',
    user_id: 'u1',
    event_id: 'ev-1',
    status: RegistrationStatus.PENDING,
    payment_method: 'RAZORPAY',
    price_at_registration: 149.99,
    razorpay_order_id: null as string | null,
    event: {
      id: 'ev-1',
      title: 'Robotics Night',
      price: 200,
      club_id: 'club-1',
    },
    ...over,
  };
}

function make(
  env: Record<string, string> = {
    RAZORPAY_KEY_ID: 'key-123',
    RAZORPAY_KEY_SECRET: SECRET,
  },
) {
  const registrations = { findOne: jest.fn() };
  const memberships = { findOne: jest.fn() };
  const webhookEvents = { insert: jest.fn().mockResolvedValue(undefined) };
  const registrationsService = {
    findOne: jest.fn(),
    linkOrderId: jest.fn().mockResolvedValue(undefined),
    confirmByOrderId: jest.fn(),
  };
  const transactions = {
    create: jest.fn().mockResolvedValue({ id: 'txn-1' }),
    findOne: jest.fn(),
    findByRegistrationId: jest.fn().mockResolvedValue([]),
    updateStatus: jest.fn().mockResolvedValue(undefined),
    updateRefundId: jest.fn().mockResolvedValue(undefined),
  };
  const audit = { log: jest.fn() };
  const inbox = { notify: jest.fn().mockResolvedValue(undefined) };
  const config = { get: (k: string) => env[k] } as unknown as ConfigService;
  const service = new PaymentsService(
    config,
    webhookEvents as never,
    registrations as never,
    memberships as never,
    registrationsService as never,
    transactions as never,
    audit as never,
    inbox as never,
  );
  return {
    service,
    registrations,
    memberships,
    webhookEvents,
    registrationsService,
    transactions,
    inbox,
  };
}

describe('PaymentsService', () => {
  beforeEach(() => jest.clearAllMocks());

  it('is off without keys', async () => {
    const { service } = make({});
    await expect(service.createOrder('reg-1', 'u1')).rejects.toThrow(
      BadRequestException,
    );
  });

  describe('createOrder', () => {
    it('charges the locked price, in paise, and links the order', async () => {
      const t = make();
      t.registrationsService.findOne.mockResolvedValue(registration());
      razorpay.orders.create.mockResolvedValue({ id: 'order_A' });
      const order = await t.service.createOrder('reg-1', 'u1');
      expect(razorpay.orders.create).toHaveBeenCalledWith(
        expect.objectContaining({ amount: 14999, currency: 'INR' }),
      );
      expect(t.registrationsService.linkOrderId).toHaveBeenCalledWith(
        'reg-1',
        'order_A',
      );
      expect(order).toEqual({
        order_id: 'order_A',
        amount: 14999,
        currency: 'INR',
        key_id: 'key-123',
        event_title: 'Robotics Night',
      });
    });

    it('reuses an open order', async () => {
      const t = make();
      t.registrationsService.findOne.mockResolvedValue(
        registration({ razorpay_order_id: 'order_A' }),
      );
      razorpay.orders.fetch.mockResolvedValue({
        id: 'order_A',
        amount: 14999,
        status: 'created',
      });
      await t.service.createOrder('reg-1', 'u1');
      expect(razorpay.orders.create).not.toHaveBeenCalled();
    });

    it('refuses registrations that are not waiting for Razorpay', async () => {
      const t = make();
      t.registrationsService.findOne.mockResolvedValue(
        registration({
          payment_method: 'UPI',
          status: RegistrationStatus.PENDING_PAYMENT,
        }),
      );
      await expect(t.service.createOrder('reg-1', 'u1')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('verifyCheckout', () => {
    const dto = {
      order_id: 'order_A',
      payment_id: 'pay_1',
      signature: sign('order_A', 'pay_1'),
    };

    function paid(
      t: ReturnType<typeof make>,
      payment: Record<string, unknown> = {},
    ) {
      t.registrations.findOne.mockResolvedValue(
        registration({
          razorpay_order_id: 'order_A',
          status: RegistrationStatus.CONFIRMED,
        }),
      );
      razorpay.payments.fetch.mockResolvedValue({
        id: 'pay_1',
        order_id: 'order_A',
        amount: 14999,
        status: 'captured',
        ...payment,
      });
    }

    it('rejects a forged signature', async () => {
      const t = make();
      await expect(
        t.service.verifyCheckout('u1', {
          ...dto,
          signature: sign('order_A', 'pay_2'),
        }),
      ).rejects.toThrow(BadRequestException);
      expect(t.transactions.create).not.toHaveBeenCalled();
    });

    it('records the payment and confirms the ticket', async () => {
      const t = make();
      paid(t);
      t.registrationsService.confirmByOrderId.mockResolvedValue({
        status: RegistrationStatus.CONFIRMED,
      });
      const result = await t.service.verifyCheckout('u1', dto);
      expect(t.transactions.create).toHaveBeenCalledWith(
        expect.objectContaining({ gateway_txn_id: 'pay_1', amount: 149.99 }),
      );
      expect(t.registrationsService.confirmByOrderId).toHaveBeenCalledWith(
        'order_A',
      );
      expect(result).toEqual({
        registration_id: 'reg-1',
        status: RegistrationStatus.CONFIRMED,
      });
      expect(razorpay.payments.refund).not.toHaveBeenCalled();
    });

    it('captures payments the account left authorised', async () => {
      const t = make();
      paid(t, { status: 'authorized' });
      razorpay.payments.capture.mockResolvedValue({
        id: 'pay_1',
        order_id: 'order_A',
        amount: 14999,
        status: 'captured',
      });
      t.registrationsService.confirmByOrderId.mockResolvedValue({
        status: RegistrationStatus.CONFIRMED,
      });
      await t.service.verifyCheckout('u1', dto);
      expect(razorpay.payments.capture).toHaveBeenCalledWith(
        'pay_1',
        14999,
        'INR',
      );
    });

    it('rejects a payment made against another order', async () => {
      const t = make();
      paid(t, { order_id: 'order_B' });
      await expect(t.service.verifyCheckout('u1', dto)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('records a payment once, whoever reports it first', async () => {
      const t = make();
      paid(t);
      const duplicate = new QueryFailedError(
        'INSERT',
        [],
        Object.assign(new Error('dup'), { code: '23505' }),
      );
      t.transactions.create.mockRejectedValue(duplicate);
      await t.service.verifyCheckout('u1', dto);
      expect(t.registrationsService.confirmByOrderId).not.toHaveBeenCalled();
    });

    it('refunds when the last seat went before the payment arrived', async () => {
      const t = make();
      paid(t);
      t.registrationsService.confirmByOrderId.mockRejectedValue(
        new ConflictException('full'),
      );
      razorpay.payments.refund.mockResolvedValue({ id: 'rfnd_1' });
      await t.service.verifyCheckout('u1', dto);
      expect(razorpay.payments.refund).toHaveBeenCalledWith('pay_1', {
        speed: 'normal',
      });
      expect(t.transactions.updateStatus).toHaveBeenCalledWith(
        'txn-1',
        'refunded',
      );
      expect(t.inbox.notify).toHaveBeenCalledWith(
        'u1',
        expect.objectContaining({ kind: 'payment_refunded' }),
      );
    });

    it('refunds a payment for the wrong amount instead of confirming', async () => {
      const t = make();
      paid(t, { amount: 100 });
      razorpay.payments.refund.mockResolvedValue({ id: 'rfnd_1' });
      await t.service.verifyCheckout('u1', dto);
      expect(t.registrationsService.confirmByOrderId).not.toHaveBeenCalled();
      expect(razorpay.payments.refund).toHaveBeenCalled();
    });
  });

  describe('webhook', () => {
    const body = (event: string, eventId = 'evt_1') => ({
      event,
      event_id: eventId,
      payload: {
        payment: {
          entity: {
            id: 'pay_1',
            order_id: 'order_A',
            amount: 14999,
            status: 'captured',
          },
        },
      },
    });

    it('confirms on payment.captured', async () => {
      const t = make();
      t.registrations.findOne.mockResolvedValue(
        registration({ razorpay_order_id: 'order_A' }),
      );
      t.registrationsService.confirmByOrderId.mockResolvedValue({
        status: RegistrationStatus.CONFIRMED,
      });
      await expect(
        t.service.handleWebhookEvent(body('payment.captured')),
      ).resolves.toEqual({ status: 'ok' });
      expect(t.registrationsService.confirmByOrderId).toHaveBeenCalledWith(
        'order_A',
      );
    });

    it('ignores a webhook it has already seen', async () => {
      const t = make();
      t.webhookEvents.insert.mockRejectedValue(new Error('duplicate key'));
      await expect(
        t.service.handleWebhookEvent(body('payment.captured')),
      ).resolves.toEqual({ status: 'already_processed' });
      expect(t.transactions.create).not.toHaveBeenCalled();
    });

    it('rejects a malformed payment', async () => {
      const t = make();
      await expect(
        t.service.handleWebhookEvent({
          event: 'payment.captured',
          payload: {},
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('refund', () => {
    function withPayment(t: ReturnType<typeof make>) {
      t.transactions.findOne.mockResolvedValue({
        id: 'txn-1',
        registration_id: 'reg-1',
        status: 'success',
        gateway_txn_id: 'pay_1',
      });
      t.registrations.findOne.mockResolvedValue(registration());
      razorpay.payments.refund.mockResolvedValue({ id: 'rfnd_1' });
    }

    it('is not for the payer', async () => {
      const t = make();
      withPayment(t);
      t.memberships.findOne.mockResolvedValue(null);
      await expect(t.service.refund('txn-1', 'u1')).rejects.toThrow(
        ForbiddenException,
      );
      expect(razorpay.payments.refund).not.toHaveBeenCalled();
    });

    it('is for the host club’s leads and treasurers', async () => {
      for (const membership of [
        { role: 'lead' },
        { role: 'core', can_manage_funds: true },
      ]) {
        const t = make();
        withPayment(t);
        t.memberships.findOne.mockResolvedValue(membership);
        await t.service.refund('txn-1', 'organiser');
        expect(t.memberships.findOne).toHaveBeenCalledWith({
          where: { club_id: 'club-1', user_id: 'organiser' },
        });
      }
      expect(razorpay.payments.refund).toHaveBeenCalledTimes(2);
    });

    it('does not refund twice', async () => {
      const t = make();
      withPayment(t);
      t.transactions.findOne.mockResolvedValue({
        id: 'txn-1',
        registration_id: 'reg-1',
        status: 'refunded',
      });
      t.memberships.findOne.mockResolvedValue({ role: 'lead' });
      await expect(t.service.refund('txn-1', 'organiser')).rejects.toThrow(
        BadRequestException,
      );
    });
  });
});
