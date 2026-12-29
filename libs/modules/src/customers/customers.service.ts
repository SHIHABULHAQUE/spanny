import { Injectable } from '@nestjs/common';
import { customers, Prisma } from '@prisma/client';
import { PrismaService } from '@spanny/core';
import { randomInt } from 'node:crypto';

/** Public shape of a customer returned by the API (never includes arrival_otp). */
export interface CustomerProfile {
  id: string;
  phone: string;
  name: string | null;
  email: string | null;
  language: string;
  referralCode: string;
  status: string;
  createdAt: Date;
}

// No 0/O/1/I so codes are easy to read out and type.
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Profile, language, notification toggle, arrival OTP. */
@Injectable()
export class CustomersService {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string) {
    return this.prisma.customers.findUnique({ where: { id } });
  }

  /** Returns the customer for this phone, creating one on first login. */
  async findOrCreateByPhone(phone: string): Promise<{ customer: customers; isNew: boolean }> {
    const existing = await this.prisma.customers.findUnique({ where: { phone } });
    if (existing) return { customer: existing, isNew: false };

    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const customer = await this.prisma.customers.create({
          data: {
            phone,
            referral_code: this.newReferralCode(),
            arrival_otp: randomInt(0, 10_000).toString().padStart(4, '0'),
          },
        });
        return { customer, isNew: true };
      } catch (err) {
        if (!(err instanceof Prisma.PrismaClientKnownRequestError) || err.code !== 'P2002')
          throw err;
        // Same phone created concurrently (double tap) → use that row; else referral code clash → retry.
        const raced = await this.prisma.customers.findUnique({ where: { phone } });
        if (raced) return { customer: raced, isNew: false };
      }
    }
    throw new Error('Could not allocate a unique referral code');
  }

  toProfile(c: customers): CustomerProfile {
    return {
      id: c.id,
      phone: c.phone,
      name: c.name,
      email: c.email,
      language: c.language,
      referralCode: c.referral_code,
      status: c.status,
      createdAt: c.created_at,
    };
  }

  private newReferralCode(): string {
    let code = 'SP';
    for (let i = 0; i < 6; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    return code;
  }
}
