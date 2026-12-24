import { Injectable, NotFoundException } from '@nestjs/common';
import { CreateAddressDto } from './dto/create-address.dto';
import { UpdateAddressDto } from './dto/update-address.dto';
import { Address } from './entities/address.entity';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../users/entities/user.entity';
import { lockUserRow } from '../users/utils/lock-user-row';
import { AppError } from '../common/errors/app-error';
import { ErrorCodes } from '../common/errors/error-codes';

const MAX_ADDRESSES_PER_USER = 20;

@Injectable()
export class AddressService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Address)
    private readonly addressRepository: Repository<Address>,
  ) {}

  async create(
    userId: number,
    createAddressDto: CreateAddressDto,
  ): Promise<Address> {
    return this.userRepository.manager.transaction(async (manager) => {
      // Locked, so requests sent together cannot all count 19.
      await lockUserRow(manager, userId);
      const addresses = manager.getRepository(Address);
      const count = await addresses.countBy({ user: { id: userId } });
      if (count >= MAX_ADDRESSES_PER_USER) {
        throw AppError.conflict(
          ErrorCodes.ADDRESS_LIMIT_REACHED,
          `An account keeps at most ${MAX_ADDRESSES_PER_USER} addresses`,
          { limit: MAX_ADDRESSES_PER_USER },
        );
      }
      const user = await manager.findOneByOrFail(User, { id: userId });
      return addresses.save(addresses.create({ ...createAddressDto, user }));
    });
  }

  async findAll(userId: number): Promise<Address[]> {
    return await this.addressRepository.find({
      where: { user: { id: userId } },
      relations: { user: true },
    });
  }

  async findOne(id: number): Promise<Address> {
    const address = await this.addressRepository.findOne({
      where: { id },
      relations: { user: true },
    });
    if (!address) throw new NotFoundException('Address not found');
    return address;
  }

  async update(id: number, updateAddressDto: UpdateAddressDto) {
    const address = await this.findOne(id);
    Object.assign(address, updateAddressDto);
    return await this.addressRepository.save(address);
  }

  async remove(id: number): Promise<void> {
    const address = await this.findOne(id);
    await this.addressRepository.remove(address);
  }
}
