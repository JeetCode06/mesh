import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { User, UserRole } from '../users/entities/user.entity';
import { Club } from '../clubs/entities/club.entity';
import {
  ClubMembership,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';
import { Category } from '../categories/entities/category.entity';
import { Event, EventStatus } from '../events/entities/event.entity';
import { CollegesService } from '../colleges/colleges.service';

const DEMO_PASSWORD = 'mesh-demo-password';
const DAY = 24 * 60 * 60 * 1000;

/**
 * Development-only demo data built from the college config: a club with a
 * lead and a member, and two upcoming events. Safe to run repeatedly.
 */
@Injectable()
export class SeedService {
  constructor(
    @InjectRepository(User) private userRepo: Repository<User>,
    @InjectRepository(Club) private clubRepo: Repository<Club>,
    @InjectRepository(ClubMembership)
    private membershipRepo: Repository<ClubMembership>,
    @InjectRepository(Category) private categoryRepo: Repository<Category>,
    @InjectRepository(Event) private eventRepo: Repository<Event>,
    private readonly colleges: CollegesService,
  ) {}

  async run() {
    // Demo data goes into the college COLLEGE_CONFIG sets up.
    const collegeId = this.colleges.bootCollegeId;
    if (!collegeId) {
      throw new BadRequestException(
        'Set COLLEGE_CONFIG to seed demo data into that college.',
      );
    }
    const config = await this.colleges.profile(collegeId);
    const domain = config.email_domains[0];
    const department = Object.keys(config.departments)[0] ?? null;
    const password = await bcrypt.hash(DEMO_PASSWORD, 12);

    const user = async (name: string, local: string) => {
      const email = `${local}@${domain}`;
      const existing = await this.userRepo.findOne({ where: { email } });
      if (existing) return existing;
      return this.userRepo.save(
        this.userRepo.create({
          name,
          email,
          password,
          is_verified: true,
          onboarding_completed: true,
          role: UserRole.STUDENT,
          college_id: collegeId,
          department,
        }),
      );
    };
    const lead = await user('Demo Lead', 'demo.lead');
    const member = await user('Demo Member', 'demo.member');

    let club = await this.clubRepo.findOne({ where: { name: 'Demo Club' } });
    if (!club) {
      club = await this.clubRepo.save(
        this.clubRepo.create({
          name: 'Demo Club',
          description: 'A sample club for trying Mesh out.',
          college_id: collegeId,
        }),
      );
    }

    const join = async (u: User, role: MembershipRole) => {
      const exists = await this.membershipRepo.findOne({
        where: { club_id: club.id, user_id: u.id },
      });
      if (!exists) {
        await this.membershipRepo.save(
          this.membershipRepo.create({ club_id: club.id, user_id: u.id, role }),
        );
      }
    };
    await join(lead, MembershipRole.LEAD);
    await join(member, MembershipRole.MEMBER);

    const category = await this.categoryRepo.findOne({ where: {} });
    const event = async (
      slug: string,
      title: string,
      inDays: number,
      price: number,
    ) => {
      const exists = await this.eventRepo.findOne({
        where: { deep_link_slug: slug },
      });
      if (exists) return;
      const start = new Date(Date.now() + inDays * DAY);
      await this.eventRepo.save(
        this.eventRepo.create({
          title,
          description: `${title}, organised by the demo club.`,
          start_time: start,
          end_time: new Date(start.getTime() + 3 * 60 * 60 * 1000),
          venue: 'Main Auditorium',
          capacity: 60,
          price,
          status: EventStatus.PUBLISHED,
          deep_link_slug: slug,
          club_id: club.id,
          college_id: collegeId,
          ...(category ? { category_id: category.id } : {}),
        }),
      );
    };
    await event('demo-workshop', 'Intro Workshop', 7, 0);
    await event('demo-hackathon', 'Weekend Hackathon', 21, 100);

    return {
      message: 'Demo data ready',
      accounts: [lead.email, member.email],
      password: DEMO_PASSWORD,
    };
  }
}
