import { Type } from '@nestjs/common';
import { PartialType } from '@nestjs/swagger';

// PartialType for a PATCH body: every field may be left out, but null is not
// the same as leaving it out. Plain PartialType lets null skip the field's
// checks, so {"title": null} reached the database and came back as a 500.
// Fields the original DTO marks optional still take null, which is how the
// panel empties one.
export function PatchType<T>(dto: Type<T>): Type<Partial<T>> {
  return PartialType(dto, { skipNullProperties: false });
}
