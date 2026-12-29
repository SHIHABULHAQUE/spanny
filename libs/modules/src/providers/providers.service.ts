import { Injectable } from '@nestjs/common';
import { Prisma, providers } from '@prisma/client';
import { PrismaService } from '@spanny/core';

/** Public shape of a provider returned by the API. */
export interface ProviderProfile {
  id: string;
  phone: string;
  name: string | null;
  status: string;
  createdAt: Date;
}

/** Onboarding wizard, provider_services, brands, trucks, packages, KYC, bank, application review. */
@Injectable()
export class ProvidersService {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string) {
    return this.prisma.providers.findUnique({ where: { id } });
  }

  /** Returns the provider for this phone, creating one (status ONBOARDING) on first login. */
  async findOrCreateByPhone(phone: string): Promise<{ provider: providers; isNew: boolean }> {
    const existing = await this.prisma.providers.findUnique({ where: { phone } });
    if (existing) return { provider: existing, isNew: false };
    try {
      return { provider: await this.prisma.providers.create({ data: { phone } }), isNew: true };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const raced = await this.prisma.providers.findUnique({ where: { phone } });
        if (raced) return { provider: raced, isNew: false };
      }
      throw err;
    }
  }

  toProfile(p: providers): ProviderProfile {
    return { id: p.id, phone: p.phone, name: p.name, status: p.status, createdAt: p.created_at };
  }
}
