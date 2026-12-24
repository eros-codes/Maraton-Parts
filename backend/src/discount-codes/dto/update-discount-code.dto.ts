import { PatchType } from '../../common/validation/patch-type';
import { CreateDiscountCodeDto } from './create-discount-code.dto';

export class UpdateDiscountCodeDto extends PatchType(CreateDiscountCodeDto) {}
