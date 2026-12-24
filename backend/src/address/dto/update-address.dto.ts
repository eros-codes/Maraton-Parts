import { PatchType } from '../../common/validation/patch-type';
import { CreateAddressDto } from './create-address.dto';

export class UpdateAddressDto extends PatchType(CreateAddressDto) {}
