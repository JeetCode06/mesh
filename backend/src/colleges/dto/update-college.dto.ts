import { PartialType } from '@nestjs/swagger';
import { NewCollegeDto } from './new-college.dto';

/** Fixing a college's details: any of name, short name, city and state. */
export class UpdateCollegeDto extends PartialType(NewCollegeDto) {}
