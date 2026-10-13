import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { College } from '../colleges/entities/college.entity';
import { User, UserRole } from '../users/entities/user.entity';
import { Club } from '../clubs/entities/club.entity';
import {
  ClubMembership,
  MembershipRole,
} from '../clubs/entities/club-membership.entity';
import { Category } from '../categories/entities/category.entity';
import { Event, EventStatus } from '../events/entities/event.entity';
import {
  ActivityPointRule,
  ActivityCategory,
} from '../activity-points/entities/activity-point-rule.entity';
import { FacultyAdvisor } from '../faculty-advisor/entities/faculty-advisor.entity';

@Injectable()
export class SeedService {
  constructor(
    @InjectRepository(College) private collegeRepo: Repository<College>,
    @InjectRepository(User) private userRepo: Repository<User>,
    @InjectRepository(Club) private clubRepo: Repository<Club>,
    @InjectRepository(ClubMembership)
    private membershipRepo: Repository<ClubMembership>,
    @InjectRepository(Category) private categoryRepo: Repository<Category>,
    @InjectRepository(Event) private eventRepo: Repository<Event>,
    @InjectRepository(ActivityPointRule)
    private ruleRepo: Repository<ActivityPointRule>,
    @InjectRepository(FacultyAdvisor)
    private faRepo: Repository<FacultyAdvisor>,
  ) {}

  async run() {
    const hashedPassword = await bcrypt.hash('secret123', 12);

    // FIX: domain_suffix stored WITHOUT @ prefix to match CollegesService.findByDomain()
    let nitc = await this.collegeRepo.findOne({
      where: { domain_suffix: 'nitc.ac.in' },
    });
    if (!nitc) {
      nitc = await this.collegeRepo.save({
        name: 'National Institute of Technology Calicut',
        domain_suffix: 'nitc.ac.in',
        location: 'Calicut, Kerala, India',
        // Regex with named groups to auto-parse cohort fields from NITC email.
        // Email format: firstname_b22001cs@nitc.ac.in
        //   programme = B/M/P (BTech/MTech/PhD)
        //   batch_year = 2-digit year (22 -> 2022)
        //   serial = numeric roll within batch (001, 042 etc)
        //   department = 2-3 char code (cs -> CS)
        roll_number_pattern:
          '^[a-z]+_(?<programme>[bmp])(?<batch_year>\\d{2})\\d+(?<department>[a-z]{2,3})@',
      });
    } else if (!nitc.roll_number_pattern) {
      await this.collegeRepo.update(nitc.id, {
        roll_number_pattern:
          '^[a-z]+_(?<programme>[bmp])(?<batch_year>\\d{2})\\d+(?<department>[a-z]{2,3})@',
      });
    }

    let techCat = await this.categoryRepo.findOne({
      where: { name: 'Technical' },
    });
    if (!techCat) {
      techCat = await this.categoryRepo.save({
        name: 'Technical',
        college: nitc,
      });
    }

    let codingClub = await this.clubRepo.findOne({
      where: { name: 'μLearn NITC' },
    });
    if (!codingClub) {
      codingClub = await this.clubRepo.save({
        name: 'μLearn NITC',
        description: 'The official coding and tech club of NITC.',
        college: nitc,
      });
    }

    let riya = await this.userRepo.findOne({
      where: { email: 'riya_b22001cs@nitc.ac.in' },
    });
    // also handle old seed email in case it exists
    const riyaOld = await this.userRepo.findOne({
      where: { email: 'riya@nitc.ac.in' },
    });
    if (!riya && !riyaOld) {
      riya = await this.userRepo.save({
        name: 'Riya Sharma',
        email: 'riya_b22001cs@nitc.ac.in',
        password: hashedPassword,
        is_verified: true,
        role: UserRole.STUDENT,
        college: nitc,
        department: 'CS',
        batch_year: 2022,
        programme: 'B',
        roll_number: 'B22001CS',
      });
    } else {
      riya = riya ?? riyaOld!;
      // backfill cohort fields if missing
      if (!riya.department) {
        await this.userRepo.update(riya.id, {
          department: 'CS',
          batch_year: 2022,
          programme: 'B',
          roll_number: 'B22001CS',
        } as any);
        riya.department = 'CS';
      }
    }

    let rahul = await this.userRepo.findOne({
      where: { email: 'rahul_b22001ec@nitc.ac.in' },
    });
    const rahulOld = await this.userRepo.findOne({
      where: { email: 'rahul@nitc.ac.in' },
    });
    if (!rahul && !rahulOld) {
      rahul = await this.userRepo.save({
        name: 'Rahul Verma',
        email: 'rahul_b22001ec@nitc.ac.in',
        password: hashedPassword,
        is_verified: true,
        role: UserRole.STUDENT,
        college: nitc,
        department: 'EC',
        batch_year: 2022,
        programme: 'B',
        roll_number: 'B22001EC',
      });
    } else {
      rahul = rahul ?? rahulOld!;
      if (!rahul.department) {
        await this.userRepo.update(rahul.id, {
          department: 'EC',
          batch_year: 2022,
          programme: 'B',
          roll_number: 'B22001EC',
        } as any);
        rahul.department = 'EC';
      }
    }

    // FIX: seed ClubMembership with LEAD role so Riya can create events via the API
    const riyaMembership = await this.membershipRepo.findOne({
      where: { club: { id: codingClub.id }, user: { id: riya.id } },
    });
    if (!riyaMembership) {
      await this.membershipRepo.save({
        club: codingClub,
        college: nitc,
        user: riya,
        role: MembershipRole.LEAD,
      });
    }

    const rahulMembership = await this.membershipRepo.findOne({
      where: { club: { id: codingClub.id }, user: { id: rahul.id } },
    });
    if (!rahulMembership) {
      await this.membershipRepo.save({
        club: codingClub,
        college: nitc,
        user: rahul,
        role: MembershipRole.MEMBER,
      });
    }

    let hackfest = await this.eventRepo.findOne({
      where: { deep_link_slug: 'hackfest-2026' },
    });
    if (!hackfest) {
      hackfest = await this.eventRepo.save({
        title: 'Hackfest 2026',
        description: 'A 24-hour hackathon open to all NITC students.',
        start_time: new Date('2026-06-10T09:00:00Z'),
        end_time: new Date('2026-06-11T09:00:00Z'),
        venue: 'Orion Barn Hall',
        capacity: 60,
        price: 200.0,
        allow_teams: true,
        max_team_size: 3,
        status: EventStatus.PUBLISHED,
        deep_link_slug: 'hackfest-2026',
        club: codingClub,
        college_id: nitc.id,
        category: techCat,
      });
    }

    // FA account — advises CS 2022 batch
    let fa = await this.userRepo.findOne({
      where: { email: 'fa_cs@nitc.ac.in' },
    });
    if (!fa) {
      fa = await this.userRepo.save({
        name: 'Dr. Priya Nair',
        email: 'fa_cs@nitc.ac.in',
        password: hashedPassword,
        is_verified: true,
        role: UserRole.FACULTY_ADVISOR,
        college: nitc,
        department: 'CS',
      });
    }
    const existingFaRecord = await this.faRepo.findOne({
      where: { user_id: fa.id, department: 'CS', batch_year: 2022 },
    });
    if (!existingFaRecord) {
      await this.faRepo.save({
        user_id: fa.id,
        department: 'CS',
        batch_year: 2022,
      });
    }

    // Admin account
    const admin = await this.userRepo.findOne({
      where: { email: 'admin@nitc.ac.in' },
    });
    if (!admin) {
      await this.userRepo.save({
        name: 'Admin NITC',
        email: 'admin@nitc.ac.in',
        password: hashedPassword,
        is_verified: true,
        role: UserRole.ADMIN,
        college: nitc,
      });
    }

    const defaultRules = [
      {
        activity_type: 'club_member',
        label: 'Club Membership (per semester)',
        category: ActivityCategory.INSTITUTE,
        points: 5,
        max_points: 30,
        description: 'Active member of a registered club for a semester',
      },
      {
        activity_type: 'club_office_bearer',
        label: 'Club Office Bearer (per semester)',
        category: ActivityCategory.INSTITUTE,
        points: 10,
        max_points: 40,
        description: 'Secretary, treasurer, or other office bearer role',
      },
      {
        activity_type: 'club_lead',
        label: 'Club Lead / President (per semester)',
        category: ActivityCategory.INSTITUTE,
        points: 15,
        max_points: 50,
        description: 'President or lead of a registered club',
      },
      {
        activity_type: 'event_attended',
        label: 'Event Attendance',
        category: ActivityCategory.INSTITUTE,
        points: 2,
        max_points: 20,
        description: 'Attended a registered college event',
      },
      {
        activity_type: 'event_organised',
        label: 'Event Organisation',
        category: ActivityCategory.INSTITUTE,
        points: 10,
        max_points: 40,
        description: 'Organised or co-organised a college event',
      },
      {
        activity_type: 'paper_published',
        label: 'Research Paper Published',
        category: ActivityCategory.DEPARTMENT,
        points: 20,
        max_points: null,
        description: 'Published in a peer-reviewed journal or conference',
      },
      {
        activity_type: 'project_internship',
        label: 'Internship / Project',
        category: ActivityCategory.DEPARTMENT,
        points: 15,
        max_points: 30,
        description: 'Completed an internship or external project',
      },
      {
        activity_type: 'hackathon_participation',
        label: 'Hackathon Participation',
        category: ActivityCategory.INSTITUTE,
        points: 5,
        max_points: 20,
        description: 'Participated in a hackathon',
      },
      {
        activity_type: 'hackathon_winner',
        label: 'Hackathon Winner',
        category: ActivityCategory.INSTITUTE,
        points: 15,
        max_points: null,
        description: 'Won a prize at a hackathon',
      },
      {
        activity_type: 'sports_participation',
        label: 'Sports Participation',
        category: ActivityCategory.INSTITUTE,
        points: 5,
        max_points: 20,
        description: 'Participated in inter-college or intra-college sports',
      },
      {
        activity_type: 'nss_ncc',
        label: 'NSS / NCC Activity',
        category: ActivityCategory.INSTITUTE,
        points: 5,
        max_points: 20,
        description: 'Participated in NSS/NCC activities',
      },
      {
        activity_type: 'cultural_participation',
        label: 'Cultural Event Participation',
        category: ActivityCategory.INSTITUTE,
        points: 5,
        max_points: 20,
        description: 'Performed or competed in cultural events',
      },
    ];

    for (const rule of defaultRules) {
      const exists = await this.ruleRepo.findOne({
        where: { activity_type: rule.activity_type },
      });
      if (!exists) await this.ruleRepo.save(rule);
    }

    return {
      message: '🌱 Database seeded successfully!',
      data: {
        college: nitc.name,
        club: codingClub.name,
        event: hackfest.title,
      },
      test_credentials: [
        {
          email: 'riya_b22001cs@nitc.ac.in',
          password: 'secret123',
          role: 'STUDENT + CLUB LEAD',
        },
        {
          email: 'rahul_b22001ec@nitc.ac.in',
          password: 'secret123',
          role: 'STUDENT + MEMBER',
        },
        {
          email: 'fa_cs@nitc.ac.in',
          password: 'secret123',
          role: 'FACULTY_ADVISOR (CS 2022)',
        },
        { email: 'admin@nitc.ac.in', password: 'secret123', role: 'ADMIN' },
      ],
    };
  }
}
