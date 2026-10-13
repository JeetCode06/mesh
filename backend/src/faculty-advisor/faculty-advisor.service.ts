import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  Document,
  Paragraph,
  Table,
  TableRow,
  TableCell,
  TextRun,
  WidthType,
  AlignmentType,
  HeadingLevel,
  Packer,
  BorderStyle,
} from 'docx';
import { FacultyAdvisor } from './entities/faculty-advisor.entity';
import {
  PointDispute,
  DisputeStatus,
} from '../activity-points/entities/point-dispute.entity';
import { User, UserRole } from '../users/entities/user.entity';
import {
  AssignFacultyAdvisorDto,
  ReviewDisputeDto,
} from './dto/faculty-advisor.dto';
import { AuditService } from '../audit/audit.service';
import { isAdminOrAbove } from '../common/utils/role-check.util';
import {
  paginateRepository,
  PaginatedResult,
} from '../common/utils/pagination.util';

@Injectable()
export class FacultyAdvisorService {
  constructor(
    @InjectRepository(FacultyAdvisor)
    private readonly faRepo: Repository<FacultyAdvisor>,
    @InjectRepository(PointDispute)
    private readonly disputeRepo: Repository<PointDispute>,
    @InjectRepository(User)
    private readonly userRepo: Repository<User>,
    private readonly auditService: AuditService,
  ) {}

  async assign(
    dto: AssignFacultyAdvisorDto,
    actorId?: string,
    ip?: string,
  ): Promise<FacultyAdvisor> {
    const user = await this.userRepo.findOne({ where: { id: dto.user_id } });
    if (!user) throw new NotFoundException('User not found');

    const previousRole = user.role;
    let roleUpgraded = false;

    if (
      user.role !== UserRole.FACULTY_ADVISOR &&
      user.role !== UserRole.ADMIN
    ) {
      await this.userRepo.update(dto.user_id, {
        role: UserRole.FACULTY_ADVISOR,
      });
      roleUpgraded = true;
    }

    const existing = await this.faRepo.findOne({
      where: {
        user_id: dto.user_id,
        department: dto.department,
        batch_year: dto.batch_year,
      },
    });
    if (existing)
      throw new ConflictException('FA already assigned to this cohort');

    const fa = this.faRepo.create(dto);
    const saved = await this.faRepo.save(fa);

    this.auditService.log({
      actorId: actorId ?? null,
      actorRole: 'admin',
      action: 'faculty_advisor.assigned',
      entityType: 'User',
      entityId: dto.user_id,
      before: roleUpgraded ? { role: previousRole } : null,
      after: {
        role: roleUpgraded ? UserRole.FACULTY_ADVISOR : previousRole,
        department: dto.department,
        batch_year: dto.batch_year,
        fa_id: saved.id,
      },
      ip: ip ?? null,
    });

    return saved;
  }

  // paginated
  async listAll(
    page = 1,
    limit = 20,
  ): Promise<PaginatedResult<FacultyAdvisor>> {
    return paginateRepository(
      this.faRepo,
      {
        relations: ['user'],
        order: { department: 'ASC', batch_year: 'ASC' },
      },
      page,
      limit,
    );
  }

  async remove(id: string): Promise<void> {
    const fa = await this.faRepo.findOne({ where: { id } });
    if (!fa) throw new NotFoundException('Assignment not found');
    await this.faRepo.delete(id);
  }

  async getCohorts(userId: string): Promise<FacultyAdvisor[]> {
    return this.faRepo.find({ where: { user_id: userId } });
  }

  async findByDepartmentAndBatch(
    department: string,
    batch_year: number,
  ): Promise<FacultyAdvisor[]> {
    return this.faRepo.find({
      where: { department, batch_year },
    });
  }

  async getPendingDisputes(
    faUserId: string,
    callerRole?: UserRole,
    collegeId?: string,
  ): Promise<PointDispute[]> {
    const isAdmin = callerRole ? isAdminOrAbove(callerRole) : false;

    const qb = this.disputeRepo
      .createQueryBuilder('d')
      .innerJoin('users', 'u', 'u.id = d.user_id')
      .where('d.status = :status', { status: DisputeStatus.PENDING })
      .leftJoinAndSelect('d.student', 'student')
      .orderBy('d.created_at', 'ASC');

    // college isolation — only show disputes for students in the same college
    if (collegeId && !isAdmin) {
      qb.andWhere('u.college_id = :collegeId', { collegeId });
    }

    if (!isAdmin) {
      const cohorts = await this.getCohorts(faUserId);
      if (cohorts.length === 0) return [];

      const conditions = cohorts.map(
        (_, i) => `(u.department = :dept${i} AND u.batch_year = :year${i})`,
      );
      const params: Record<string, unknown> = {};
      cohorts.forEach((c, i) => {
        params[`dept${i}`] = c.department;
        params[`year${i}`] = c.batch_year;
      });

      qb.andWhere(`(${conditions.join(' OR ')})`, params);
    }

    return qb.getMany();
  }

  /**
   * callerRole param added. Admins bypass cohort access check
   * so they can review any dispute, matching getPendingDisputes behaviour.
   * collegeId validation to prevent cross-college dispute review
   */
  async reviewDispute(
    disputeId: string,
    faUserId: string,
    dto: ReviewDisputeDto,
    ip?: string,
    callerRole?: UserRole,
    faCollegeId?: string,
  ): Promise<PointDispute> {
    const dispute = await this.disputeRepo.findOne({
      where: { id: disputeId },
      relations: ['student'],
    });
    if (!dispute) throw new NotFoundException('Dispute not found');
    if (dispute.status !== DisputeStatus.PENDING) {
      throw new ConflictException('Dispute has already been reviewed');
    }

    // Admins/SUPERADMINs skip cohort check — they can review any dispute
    const isAdmin = callerRole ? isAdminOrAbove(callerRole) : false;

    // college isolation — FA can only review students in their college
    if (faCollegeId && dispute.student.college_id !== faCollegeId) {
      throw new ForbiddenException('This student is not in your college');
    }

    if (!isAdmin) {
      const cohorts = await this.getCohorts(faUserId);
      const hasAccess = cohorts.some(
        (c) =>
          c.department === dispute.student.department &&
          c.batch_year === dispute.student.batch_year,
      );
      if (!hasAccess)
        throw new ForbiddenException(
          'This student is not in your assigned cohort',
        );
    }

    const before = {
      status: dispute.status,
      override_points: dispute.override_points,
      reviewer_note: dispute.reviewer_note,
    };

    dispute.status = dto.status as DisputeStatus;
    dispute.faculty_advisor_id = faUserId;
    dispute.override_points = dto.override_points ?? null;
    dispute.reviewer_note = dto.reviewer_note ?? null;

    const saved = await this.disputeRepo.save(dispute);

    this.auditService.log({
      actorId: faUserId,
      actorRole: isAdmin ? 'admin' : 'faculty_advisor',
      action: `dispute.${dto.status.toLowerCase()}`,
      entityType: 'PointDispute',
      entityId: disputeId,
      before,
      after: {
        status: dto.status,
        override_points: dto.override_points ?? null,
        reviewer_note: dto.reviewer_note ?? null,
      },
      ip: ip ?? null,
    });

    return saved;
  }

  // ── Annexure III DOCX generation ─────────────────────────────────────────
  // Returns a Buffer containing the .docx file for a student's full activity
  // credit record. FA downloads this at year end for submission to academia.

  async generateAnnexureIII(
    studentId: string,
    faUserId: string,
    callerRole?: UserRole,
    faCollegeId?: string,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const student = await this.userRepo.findOne({ where: { id: studentId } });
    if (!student) throw new NotFoundException('Student not found');

    const isAdmin = callerRole ? isAdminOrAbove(callerRole) : false;

    if (faCollegeId && student.college_id !== faCollegeId) {
      throw new ForbiddenException('This student is not in your college');
    }

    if (!isAdmin) {
      const cohorts = await this.getCohorts(faUserId);
      const hasAccess = cohorts.some(
        (c) =>
          c.department === student.department &&
          c.batch_year === student.batch_year,
      );
      if (!hasAccess) {
        throw new ForbiddenException(
          'This student is not in your assigned cohort',
        );
      }
    }

    const disputes = await this.disputeRepo.find({
      where: { user_id: studentId },
      order: { created_at: 'ASC' },
    });

    const headerStyle = { bold: true };
    const cellBorder = {
      top: { style: BorderStyle.SINGLE, size: 1 },
      bottom: { style: BorderStyle.SINGLE, size: 1 },
      left: { style: BorderStyle.SINGLE, size: 1 },
      right: { style: BorderStyle.SINGLE, size: 1 },
    };

    const makeCell = (text: string, bold = false) =>
      new TableCell({
        borders: cellBorder,
        children: [
          new Paragraph({
            children: [new TextRun({ text, bold, size: 20 })],
          }),
        ],
      });

    const headerRow = new TableRow({
      tableHeader: true,
      children: [
        makeCell('#', true),
        makeCell('Activity', true),
        makeCell('Category', true),
        makeCell('Semester', true),
        makeCell('Claimed Points', true),
        makeCell('Status', true),
        makeCell('Awarded Points', true),
        makeCell('FA Note', true),
      ],
    });

    const dataRows = disputes.map((d, i) => {
      const awarded =
        d.status === DisputeStatus.APPROVED
          ? String(d.override_points ?? '(rule default)')
          : '-';
      return new TableRow({
        children: [
          makeCell(String(i + 1)),
          makeCell(d.activity_details.substring(0, 120)),
          makeCell(d.category),
          makeCell(d.semester ?? '-'),
          makeCell('-'),
          makeCell(d.status),
          makeCell(awarded),
          makeCell(d.reviewer_note ?? ''),
        ],
      });
    });

    const approvedTotal = disputes.filter(
      (d) => d.status === DisputeStatus.APPROVED,
    ).length;
    const pendingTotal = disputes.filter(
      (d) => d.status === DisputeStatus.PENDING,
    ).length;

    const doc = new Document({
      sections: [
        {
          children: [
            new Paragraph({
              text: 'Annexure III - Activity Credit Report',
              heading: HeadingLevel.HEADING_1,
              alignment: AlignmentType.CENTER,
            }),
            new Paragraph({
              children: [
                new TextRun({
                  text: 'Student Activity Credit Summary',
                  ...headerStyle,
                }),
              ],
              alignment: AlignmentType.CENTER,
            }),
            new Paragraph({ text: '' }),
            new Paragraph({
              children: [
                new TextRun({ text: 'Name: ', ...headerStyle }),
                new TextRun({ text: student.name }),
              ],
            }),
            new Paragraph({
              children: [
                new TextRun({ text: 'Roll No: ', ...headerStyle }),
                new TextRun({ text: student.roll_number ?? '-' }),
              ],
            }),
            new Paragraph({
              children: [
                new TextRun({ text: 'Department: ', ...headerStyle }),
                new TextRun({ text: student.department ?? '-' }),
              ],
            }),
            new Paragraph({
              children: [
                new TextRun({ text: 'Programme: ', ...headerStyle }),
                new TextRun({ text: student.programme ?? '-' }),
              ],
            }),
            new Paragraph({
              children: [
                new TextRun({ text: 'Batch Year: ', ...headerStyle }),
                new TextRun({
                  text: student.batch_year ? String(student.batch_year) : '-',
                }),
              ],
            }),
            new Paragraph({ text: '' }),
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: [headerRow, ...dataRows],
            }),
            new Paragraph({ text: '' }),
            new Paragraph({
              children: [
                new TextRun({ text: 'Summary: ', bold: true }),
                new TextRun({
                  text: `${approvedTotal} approved, ${pendingTotal} pending verification`,
                }),
              ],
            }),
            new Paragraph({ text: '' }),
            new Paragraph({
              children: [
                new TextRun({
                  text: 'Faculty Advisor Signature: ___________________________',
                }),
              ],
            }),
            new Paragraph({
              children: [
                new TextRun({ text: 'Date: ___________________________' }),
              ],
            }),
          ],
        },
      ],
    });

    const buffer = Buffer.from(await Packer.toBuffer(doc));
    const safeName = student.name.replace(/[^a-zA-Z0-9]/g, '_');
    const filename = `Annexure_III_${safeName}_${student.roll_number ?? studentId}.docx`;

    return { buffer, filename };
  }
}
