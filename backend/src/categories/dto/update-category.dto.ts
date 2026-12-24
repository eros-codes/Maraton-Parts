import { PatchType } from '../../common/validation/patch-type';
import { CreateCategoryDto } from './create-category.dto';

export class UpdateCategoryDto extends PatchType(CreateCategoryDto) {}
