/**
 * Demo data: 1 super admin, 5 organisations, and per organisation:
 * - 1 org admin, 2 hostel managers (boys/girls), 2 wardens (boys/girls)
 * - 2 mess managers and 2 caretakers, one per hostel side (both roles enabled for boys' and girls' hostels in
 *   every organisation except the last one, which shows the "role disabled" state); caretakers are assigned
 *   to a whole hostel, a floor or single rooms
 * - 1 Security account (security@<domain>)
 * - 6 hostels (3 boys + 3 girls), 120 rooms per hostel (720 rooms per org = 3,600 total)
 * - 3,000 students per org (1,500 male + 1,500 female = 15,000 students total)
 * - 2,000 active allocations per org (10,000 total active allocations) + vacated history
 * - Complaints, leave requests, outings, notices, mess menus, attendance and applications across all tables.
 *
 * Every demo account uses the password: Password@123
 */
const bcrypt = require('bcrypt');
const env = require('../../config/env');
const { encrypt, phoneIndex } = require('../../utils/fieldCrypto');

const DEMO_PASSWORD = 'Password@123';

const TABLES = [
  'audit_logs',
  'visitor_requests',
  'smart_card_people',
  'smart_card_requests',
  'notice_target_values',
  'mess_menus',
  'outing_requests',
  'hostel_applications',
  'refresh_tokens',
  'user_sessions',
  'attendance',
  'notices',
  'leave_requests',
  'disciplinary_attachments',
  'disciplinary_events',
  'disciplinary_issues',
  'complaints',
  'allocations',
  'students',
  'rooms',
  'caretaker_assignments',
  'warden_assignments',
  'hostel_wardens',
  'hostels',
  'users',
  'organisations',
];

const ORGANISATIONS = [
  {
    name: 'Greenfield Institute of Technology',
    code: 'GIT',
    domain: 'git.edu',
    address: '12 Lake View Road, Bengaluru',
    contact_phone: '+91 80 4000 1000',
  },
  {
    name: 'Riverside College of Engineering',
    code: 'RCE',
    domain: 'rce.edu',
    address: '45 Riverside Avenue, Chennai',
    contact_phone: '+91 44 4000 2000',
  },
  {
    name: 'Apex Institute of Science & Technology',
    code: 'AIST',
    domain: 'aist.edu',
    address: '88 Cyber City Highway, Hyderabad',
    contact_phone: '+91 40 4000 3000',
  },
  {
    name: 'National Institute of Technology & Management',
    code: 'NITM',
    domain: 'nitm.edu',
    address: '102 University Enclave, Pune',
    contact_phone: '+91 20 4000 4000',
  },
  {
    name: 'Horizon University of Engineering',
    code: 'HUE',
    domain: 'hue.edu',
    address: '54 Avinashi Road, Coimbatore',
    contact_phone: '+91 422 4000 5000',
  },
];

const HOSTELS = [
  { name: 'Aryabhata Hall', code: 'BH1', gender: 'male' },
  { name: 'Raman Hall', code: 'BH2', gender: 'male' },
  { name: 'Kalam Hall', code: 'BH3', gender: 'male' },
  { name: 'Sarojini Hall', code: 'GH1', gender: 'female' },
  { name: 'Kalpana Hall', code: 'GH2', gender: 'female' },
  { name: 'Gargi Hall', code: 'GH3', gender: 'female' },
];

const MALE_NAMES = [
  'Aarav', 'Vihaan', 'Arjun', 'Rohan', 'Karthik', 'Aditya', 'Nikhil', 'Rahul', 'Siddharth', 'Varun',
  'Pranav', 'Harish', 'Manoj', 'Suresh', 'Kiran', 'Deepak', 'Abhishek', 'Gautam', 'Yash', 'Tarun',
  'Akhil', 'Anirudh', 'Chaitanya', 'Devansh', 'Girish', 'Hemant', 'Jayant', 'Madhav', 'Naveen', 'Prashant',
  'Raghav', 'Rishi', 'Sameer', 'Tanmay', 'Utkarsh', 'Vignesh', 'Vivek', 'Akash', 'Amey', 'Bhavesh',
  'Chetan', 'Darshan', 'Ishaan', 'Kunal', 'Mayank', 'Nitin', 'Parth', 'Rohit', 'Sachin', 'Tejas',
  'Ajay', 'Alok', 'Amit', 'Anand', 'Aniket', 'Anupam', 'Arpit', 'Ashish', 'Ayush', 'Bharat',
  'Brijesh', 'Chandan', 'Chinmay', 'Devendra', 'Dharmesh', 'Dinesh', 'Gagan', 'Gaurav', 'Govind', 'Harshit',
  'Jagdish', 'Jaspreet', 'Jitendra', 'Kamal', 'Keshav', 'Lalit', 'Lokesh', 'Manish', 'Mohan', 'Mukesh',
  'Narendra', 'Naresh', 'Neeraj', 'Omkar', 'Pankaj', 'Pawan', 'Piyush', 'Praveen', 'Rajesh', 'Rakesh',
  'Ramesh', 'Ravi', 'Rupesh', 'Sandeep', 'Sanjay', 'Satish', 'Saurabh', 'Shivam', 'Sriram', 'Subhash',
  'Suraj',
];

const FEMALE_NAMES = [
  'Ananya', 'Diya', 'Ishita', 'Kavya', 'Meera', 'Priya', 'Sneha', 'Pooja', 'Nisha', 'Riya',
  'Aditi', 'Shreya', 'Lakshmi', 'Divya', 'Swathi', 'Neha', 'Tanvi', 'Bhavya', 'Keerthi', 'Sanjana',
  'Akshara', 'Apoorva', 'Charvi', 'Deepika', 'Gayatri', 'Harini', 'Janani', 'Lavanya', 'Malini', 'Nandini',
  'Pallavi', 'Radha', 'Roshni', 'Samiksha', 'Tejaswi', 'Vaishnavi', 'Yamini', 'Anushka', 'Avani', 'Bhoomi',
  'Chhavi', 'Damini', 'Ekta', 'Ishani', 'Jyoti', 'Kalyani', 'Maya', 'Netra', 'Payal', 'Ritu',
  'Aashi', 'Aastha', 'Alka', 'Amita', 'Anjali', 'Ankita', 'Archana', 'Asha', 'Barkha', 'Chaitali',
  'Deepa', 'Dipti', 'Garima', 'Geeta', 'Gunjan', 'Harsha', 'Hema', 'Indu', 'Jaya', 'Juhi',
  'Kajal', 'Kalpana', 'Kamini', 'Kanchan', 'Kiran', 'Komal', 'Krutika', 'Lata', 'Madhu', 'Mamta',
  'Manju', 'Meena', 'Megha', 'Mona', 'Mukta', 'Naina', 'Namrata', 'Neetu', 'Nikita', 'Nupur',
  'Parul', 'Prachi', 'Prerna', 'Radhika', 'Rashmi', 'Reena', 'Richa', 'Rina', 'Rohini', 'Rupa',
  'Sangeeta',
];

const LAST_NAMES = [
  'Sharma', 'Iyer', 'Reddy', 'Nair', 'Patel', 'Gupta', 'Menon', 'Rao', 'Das', 'Kulkarni',
  'Verma', 'Singh', 'Joshi', 'Bhat', 'Pillai', 'Choudhury', 'Banerjee', 'Mukherjee', 'Kumar', 'Mishra',
  'Pandey', 'Sengupta', 'Deshmukh', 'Bose', 'Chatterjee', 'Naidu', 'Shetty', 'Hegde', 'Gowda', 'Venkatesh',
  'Agarwal', 'Bhattacharya', 'Chauhan', 'Dixit', 'Dubey', 'Ghosh', 'Goswami', 'Jain', 'Jha', 'Kapoor',
  'Khan', 'Khanna', 'Mehta', 'Nambiar', 'Patil', 'Prasad', 'Rajan', 'Saxena', 'Seth', 'Shah',
  'Sinha', 'Trivedi', 'Varma', 'Yadav', 'Aggarwal', 'Bajpai', 'Balakrishnan', 'Basu', 'Bhargava', 'Chakraborty',
  'Dhar', 'Dutta', 'Ganguly', 'Garg', 'Grover', 'Iyengar', 'Khatri', 'Kohli', 'Mahajan', 'Malhotra',
  'Marathe', 'Mathur', 'Mittal', 'Mudaliar', 'Mukhopadhyay', 'Nadkarni', 'Nagar', 'Nayak', 'Pai', 'Pandit',
  'Pillay', 'Purohit', 'Ranganathan', 'Rastogi', 'Ray', 'Sabharwal', 'Saha', 'Sarin', 'Saroj', 'Sawant',
  'Sen', 'Sethuraman', 'Shukla', 'Somani', 'Srinivasan', 'Sundaram', 'Talwar', 'Tandon', 'Thakur', 'Tripathi',
  'Unnikrishnan', 'Upadhyay', 'Vaishnav',
];

const DEPARTMENTS = [
  'Computer Science',
  'Electronics',
  'Mechanical',
  'Civil',
  'Information Technology',
  'Electrical',
  'Artificial Intelligence',
  'Biotechnology',
];

function isoDate(offsetDays = 0) {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function timestamp(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

const pad = (n, size = 2) => String(n).padStart(size, '0');

function demoDateOfBirth(i, withinGender = i) {
  if (withinGender <= 14) {
    // Guarantee upcoming birthdays in the 0-6 day window for both genders in every org
    const offset = (withinGender - 1) % 7;
    const d = new Date(Date.now() + offset * 86400000);
    const year = 2003 + (withinGender % 4);
    return `${year}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  }
  const year = 2002 + (withinGender % 5);
  const month = (withinGender % 12) + 1;
  const day = (withinGender % 28) + 1;
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Contact details encryption helper */
function protectUser(row) {
  return {
    must_change_password: false,
    ...row,
    phone: row.phone ? encrypt(row.phone) : null,
    phone_hash: row.phone ? phoneIndex(row.phone) : null,
  };
}

function protectStudent(row) {
  return {
    ...row,
    guardian_name: row.guardian_name ? encrypt(row.guardian_name) : null,
    guardian_phone: row.guardian_phone ? encrypt(row.guardian_phone) : null,
    address: row.address ? encrypt(row.address) : null,
  };
}

async function assertSafeToSeed(_knex) {
  if (!env.isProd) return;
  if (process.env.ALLOW_DEMO_SEED !== 'true') {
    throw new Error('Refusing to load demo data with NODE_ENV=production (set ALLOW_DEMO_SEED=true to override).');
  }
}

exports.seed = async function seed(knex) {
  await assertSafeToSeed(knex);
  await knex.raw('SET FOREIGN_KEY_CHECKS = 0');
  for (const table of TABLES) {
    await knex.raw('TRUNCATE TABLE ??', [table]);
  }
  await knex.raw('SET FOREIGN_KEY_CHECKS = 1');

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, env.BCRYPT_ROUNDS);

  // 1. Super Admin
  await knex('users').insert(
    protectUser({
      organisation_id: null,
      name: 'Platform Super Admin',
      email: 'super@hms.dev',
      password_hash: passwordHash,
      role: 'super_admin',
      gender: null,
      phone: '+91 90000 00000',
      is_active: 1,
    }),
  );

  const STUDENTS_PER_ORG = 3000; // 3,000 per org * 5 orgs = 15,000 students
  const ALLOCATED_PER_GENDER = 1000; // 1,000 male + 1,000 female = 2,000 active allocations per org

  for (const [orgIndex, org] of ORGANISATIONS.entries()) {
    // 2. Insert Organisation
    const supportRolesEnabled = orgIndex < ORGANISATIONS.length - 1;
    const [organisationId] = await knex('organisations').insert({
      name: org.name,
      code: org.code,
      address: org.address,
      contact_email: `office@${org.domain}`,
      contact_phone: org.contact_phone,
      is_active: true,
      applications_open_male: true,
      applications_open_female: true,
      mess_manager_boys_enabled: supportRolesEnabled,
      mess_manager_girls_enabled: supportRolesEnabled,
      caretaker_boys_enabled: supportRolesEnabled,
      caretaker_girls_enabled: supportRolesEnabled,
    });

    // 3. Staff Users
    const [adminId] = await knex('users').insert(
      protectUser({
        organisation_id: organisationId,
        name: `${org.code} Administrator`,
        email: `admin@${org.domain}`,
        password_hash: passwordHash,
        role: 'org_admin',
        gender: orgIndex % 2 === 0 ? 'male' : 'female',
        phone: `+91 9100${orgIndex}0 00001`,
        is_active: 1,
      }),
    );

    await knex('users').insert(
      protectUser({
        organisation_id: organisationId,
        name: `${org.code} Boys Manager`,
        email: `boys.manager@${org.domain}`,
        password_hash: passwordHash,
        role: 'boys_hostel_manager',
        gender: 'male',
        phone: `+91 9150${orgIndex}0 00001`,
        is_active: 1,
      }),
    );

    await knex('users').insert(
      protectUser({
        organisation_id: organisationId,
        name: `${org.code} Girls Manager`,
        email: `girls.manager@${org.domain}`,
        password_hash: passwordHash,
        role: 'girls_hostel_manager',
        gender: 'female',
        phone: `+91 9150${orgIndex}0 00002`,
        is_active: 1,
      }),
    );

    // One common Security account for the gate of both boys' and girls' hostels.
    await knex('users').insert(
      protectUser({
        organisation_id: organisationId,
        name: `${org.code} Security`,
        email: `security@${org.domain}`,
        password_hash: passwordHash,
        role: 'security',
        gender: null,
        phone: `+91 9180${orgIndex}0 00001`,
        is_active: 1,
      }),
    );

    // Mess managers and caretakers, one per hostel side (male = boys' hostels, female = girls' hostels).
    const caretakerIds = {};
    if (supportRolesEnabled) {
      const supportStaff = [
        ['mess_manager', 'male', 'Mess Manager (Boys)', 'mess.manager', 'male', '00001'],
        ['mess_manager', 'female', 'Mess Manager (Girls)', 'mess.manager.girls', 'female', '00003'],
        ['caretaker', 'female', 'Caretaker (Girls)', 'caretaker', 'female', '00002'],
        ['caretaker', 'male', 'Caretaker (Boys)', 'caretaker.boys', 'male', '00004'],
      ];
      for (const [role, side, label, local, gender, phoneSuffix] of supportStaff) {
        const [userId] = await knex('users').insert(
          protectUser({
            organisation_id: organisationId,
            name: `${org.code} ${label}`,
            email: `${local}@${org.domain}`,
            password_hash: passwordHash,
            role,
            gender,
            hostel_gender: side,
            phone: `+91 9170${orgIndex}0 ${phoneSuffix}`,
            is_active: 1,
          }),
        );
        if (role === 'caretaker') caretakerIds[side] = userId;
      }
    }

    const [maleWardenId] = await knex('users').insert(
      protectUser({
        organisation_id: organisationId,
        name: `${org.code} Male Warden`,
        email: `warden.male@${org.domain}`,
        password_hash: passwordHash,
        role: 'warden',
        gender: 'male',
        phone: `+91 9200${orgIndex}0 00001`,
        is_active: 1,
      }),
    );

    const [femaleWardenId] = await knex('users').insert(
      protectUser({
        organisation_id: organisationId,
        name: `${org.code} Female Warden`,
        email: `warden.female@${org.domain}`,
        password_hash: passwordHash,
        role: 'warden',
        gender: 'female',
        phone: `+91 9200${orgIndex}0 00002`,
        is_active: 1,
      }),
    );

    const wardenIds = { male: maleWardenId, female: femaleWardenId };

    // 4. Hostels (6 per org: 3 male, 3 female)
    const hostelRecords = [];
    for (const h of HOSTELS) {
      const [hostelId] = await knex('hostels').insert({
        organisation_id: organisationId,
        name: `${h.name} (${org.code})`,
        code: `${h.code}`,
        gender: h.gender,
        address: `${h.name}, ${org.name} Campus`,
        is_active: true,
      });

      await knex('hostel_wardens').insert({
        organisation_id: organisationId,
        hostel_id: hostelId,
        user_id: wardenIds[h.gender],
      });

      await knex('warden_assignments').insert({
        organisation_id: organisationId,
        hostel_id: hostelId,
        user_id: wardenIds[h.gender],
        scope_type: 'hostel',
      });

      hostelRecords.push({ id: hostelId, gender: h.gender, code: h.code });
    }

    // Caretakers: the girls' one looks after the first girls' hostel and floor 2 of the second;
    // the boys' one looks after floor 1 and room 301 of the first boys' hostel.
    if (caretakerIds.male) {
      const boys = hostelRecords.filter((h) => h.gender === 'male');
      const girls = hostelRecords.filter((h) => h.gender === 'female');
      await knex('caretaker_assignments').insert([
        { organisation_id: organisationId, user_id: caretakerIds.female, hostel_id: girls[0].id, scope_type: 'hostel' },
        { organisation_id: organisationId, user_id: caretakerIds.female, hostel_id: girls[1].id, scope_type: 'floor', floor: 2 },
        { organisation_id: organisationId, user_id: caretakerIds.male, hostel_id: boys[0].id, scope_type: 'floor', floor: 1 },
        { organisation_id: organisationId, user_id: caretakerIds.male, hostel_id: boys[0].id, scope_type: 'room', room_number: '301' },
      ]);
    }

    // 5. Rooms: 120 rooms per hostel (40 rooms per floor across 3 floors)
    // Floor 1: 101-140 (quad: 4 beds) = 160 beds
    // Floor 2: 201-240 (double: 2 beds) = 80 beds
    // Floor 3: 301-340 (quad: 4 beds, last 2 maintenance) = 152 active beds
    // Total per hostel = 120 rooms, 392 active capacity
    const roomBatch = [];
    for (const hostel of hostelRecords) {
      for (let floor = 1; floor <= 3; floor += 1) {
        for (let r = 1; r <= 40; r += 1) {
          const roomNumber = `${floor}${pad(r, 2)}`;
          const isMaintenance = floor === 3 && r >= 39;
          const roomType = floor === 2 ? 'double' : 'quad';
          const capacity = floor === 2 ? 2 : 4;
          roomBatch.push({
            organisation_id: organisationId,
            hostel_id: hostel.id,
            room_number: roomNumber,
            floor,
            capacity,
            room_type: roomType,
            status: isMaintenance ? 'maintenance' : 'active',
          });
        }
      }
    }
    await knex.batchInsert('rooms', roomBatch, 500);

    // Fetch created rooms with IDs
    const createdRooms = await knex('rooms')
      .where({ organisation_id: organisationId })
      .select('id', 'hostel_id', 'capacity', 'status');

    // Group active rooms by hostel
    const roomsByHostel = new Map();
    for (const h of hostelRecords) {
      roomsByHostel.set(
        h.id,
        createdRooms.filter((r) => r.hostel_id === h.id && r.status === 'active').map((r) => ({ ...r, used: 0 })),
      );
    }

    // 6. Generate 3,000 Students for this Organisation (1,500 Male, 1,500 Female)
    const userBatch = [];
    for (let i = 1; i <= STUDENTS_PER_ORG; i += 1) {
      const isMale = i <= STUDENTS_PER_ORG / 2;
      const gender = isMale ? 'male' : 'female';
      const namePool = isMale ? MALE_NAMES : FEMALE_NAMES;
      const firstIdx = (i * 37 + orgIndex * 43) % namePool.length;
      const lastIdx = (i * 59 + orgIndex * 67 + Math.floor(i / 13)) % LAST_NAMES.length;
      const first = namePool[firstIdx];
      const last = LAST_NAMES[lastIdx];
      const email = i === 1 ? `student01@${org.domain}` : `student${pad(i, 4)}@${org.domain}`;

      userBatch.push(
        protectUser({
          organisation_id: organisationId,
          name: `${first} ${last}`,
          email,
          password_hash: passwordHash,
          role: 'student',
          gender,
          phone: `+91 98${orgIndex}${pad(i % 1000, 3)} ${pad(i % 10000, 4)}`,
          is_active: 1,
        }),
      );
    }
    await knex.batchInsert('users', userBatch, 500);

    // Query back the inserted student users to link with student records
    const insertedUsers = await knex('users')
      .where({ organisation_id: organisationId, role: 'student' })
      .select('id', 'email', 'gender')
      .orderBy('id', 'asc');

    const studentBatch = [];
    for (let i = 1; i <= STUDENTS_PER_ORG; i += 1) {
      const u = insertedUsers[i - 1];
      const withinGender = i <= STUDENTS_PER_ORG / 2 ? i : i - STUDENTS_PER_ORG / 2;
      const lastIdx = (i * 59 + orgIndex * 67 + Math.floor(i / 13)) % LAST_NAMES.length;
      const last = LAST_NAMES[lastIdx];
      studentBatch.push(
        protectStudent({
          user_id: u.id,
          organisation_id: organisationId,
          register_no: `${org.code}26${pad(i, 4)}`,
          department: DEPARTMENTS[i % DEPARTMENTS.length],
          year: (i % 4) + 1,
          guardian_name: `${['Mr.', 'Mrs.'][i % 2]} ${last}`,
          guardian_phone: `+91 97${orgIndex}${pad(i % 1000, 3)} ${pad(i % 10000, 4)}`,
          address: `${i} Campus Road, ${['Bengaluru', 'Chennai', 'Hyderabad', 'Pune', 'Coimbatore'][i % 5]}`,
          date_of_birth: demoDateOfBirth(i, withinGender),
        }),
      );
    }
    await knex.batchInsert('students', studentBatch, 500);

    // Query back inserted student IDs
    const insertedStudents = await knex('students')
      .where({ organisation_id: organisationId })
      .select('id', 'user_id')
      .orderBy('id', 'asc');

    // Combine into student metadata objects
    const allStudents = insertedStudents.map((st, idx) => ({
      id: st.id,
      userId: st.user_id,
      gender: insertedUsers[idx].gender,
      index: idx + 1,
    }));

    // 7. Allocations (1,000 male + 1,000 female = 2,000 active allocations per org)
    const maleHostels = hostelRecords.filter((h) => h.gender === 'male');
    const femaleHostels = hostelRecords.filter((h) => h.gender === 'female');

    const allocationBatch = [];
    const allocatedList = [];

    const placeInHostel = (student, hostelList) => {
      // Pick a hostel in round-robin to evenly distribute
      const h = hostelList[student.index % hostelList.length];
      const rooms = roomsByHostel.get(h.id);
      const room = rooms.find((r) => r.used < r.capacity);
      if (room) {
        room.used += 1;
        return { hostelId: h.id, roomId: room.id };
      }
      // Fallback to any room in the gender's hostels
      for (const altH of hostelList) {
        const altRooms = roomsByHostel.get(altH.id);
        const altRoom = altRooms.find((r) => r.used < r.capacity);
        if (altRoom) {
          altRoom.used += 1;
          return { hostelId: altH.id, roomId: altRoom.id };
        }
      }
      return null;
    };

    for (const student of allStudents) {
      const withinGender = student.gender === 'male' ? student.index : student.index - STUDENTS_PER_ORG / 2;
      if (withinGender > ALLOCATED_PER_GENDER) continue; // Only allocate first 1,000 of each gender

      const targetHostels = student.gender === 'male' ? maleHostels : femaleHostels;
      const slot = placeInHostel(student, targetHostels);
      if (!slot) continue;

      allocationBatch.push({
        organisation_id: organisationId,
        student_id: student.id,
        room_id: slot.roomId,
        allocated_by: adminId,
        start_date: isoDate(-120 + (withinGender % 60)),
        end_date: null,
        status: 'active',
      });

      allocatedList.push({
        ...student,
        hostelId: slot.hostelId,
        roomId: slot.roomId,
      });
    }

    // Historical vacated allocations for 20 unallocated students
    for (let v = 1; v <= 20; v += 1) {
      const st = allStudents[ALLOCATED_PER_GENDER + v];
      const targetH = st.gender === 'male' ? maleHostels[0] : femaleHostels[0];
      const firstRoom = roomsByHostel.get(targetH.id)[0];
      allocationBatch.push({
        organisation_id: organisationId,
        student_id: st.id,
        room_id: firstRoom.id,
        allocated_by: adminId,
        start_date: isoDate(-300),
        end_date: isoDate(-120),
        status: 'vacated',
      });
    }
    await knex.batchInsert('allocations', allocationBatch, 500);

    // 8. Complaints (30 diverse complaints per org)
    const complaintStatuses = ['open', 'in_progress', 'resolved', 'closed'];
    const complaintBatch = [];

    const complaintTemplates = [
      ['electrical', 'Ceiling fan making loud noise', 'The fan bearing is rattling continuously.'],
      ['plumbing', 'Washroom tap leaking', 'Tap does not shut off completely, wasting water.'],
      ['internet', 'Wi-Fi disconnects frequently', 'Cannot connect to hostel Wi-Fi during study hours.'],
      ['cleaning', 'Corridor dustbin overflow', 'Dustbin near room entrance has not been cleared.'],
      ['furniture', 'Study desk drawer broken', 'Drawer slider came off the rails.'],
      ['mess', 'Breakfast served cold', 'Food was lukewarm and tea was cold this morning.'],
      ['other', 'Window latch jammed', 'Unable to latch the window before sleep.'],
      ['electrical', 'Tube light flickering', 'Tube light above study table blinks intermittently.'],
      ['plumbing', 'Low water pressure on top floor', 'Water pressure is weak in morning hours.'],
      ['cleaning', 'Common room sweep needed', 'Floor has litter after last evening event.'],
    ];

    for (let c = 0; c < 30; c += 1) {
      const student = allocatedList[(c * 17) % allocatedList.length];
      const [category, title, desc] = complaintTemplates[c % complaintTemplates.length];
      const status = complaintStatuses[c % complaintStatuses.length];
      const done = status === 'resolved' || status === 'closed';

      complaintBatch.push({
        organisation_id: organisationId,
        student_id: student.id,
        hostel_id: student.hostelId,
        category,
        title: `${title} - Room ${c + 101}`,
        description: desc,
        status,
        assigned_to: status === 'open' ? null : wardenIds[student.gender],
        resolved_at: done ? timestamp(-c) : null,
        created_at: timestamp(-(c + 2)),
      });
    }
    await knex.batchInsert('complaints', complaintBatch, 500);

    // 9. Leave Requests (30 per org)
    const leaveReasons = [
      'Attending family wedding at hometown.',
      'Medical checkup and dental appointment.',
      'Inter-college hackathon and technical symposium.',
      'Semester break travel and family visit.',
      'Fever and cold, recovering at home.',
      'Passport verification at regional passport office.',
    ];
    const leaveStatuses = ['pending', 'approved', 'rejected'];
    const leaveBatch = [];

    for (let l = 0; l < 30; l += 1) {
      const student = allocatedList[(l * 13) % allocatedList.length];
      const status = leaveStatuses[l % leaveStatuses.length];
      const reviewed = status !== 'pending';

      leaveBatch.push({
        organisation_id: organisationId,
        student_id: student.id,
        from_date: isoDate((l % 10) - 5),
        to_date: isoDate((l % 10) - 2),
        reason: leaveReasons[l % leaveReasons.length],
        status,
        reviewed_by: reviewed ? wardenIds[student.gender] : null,
        reviewed_at: reviewed ? timestamp(-1) : null,
        review_note: status === 'rejected' ? 'Insufficient notice.' : reviewed ? 'Approved. Return on time.' : null,
      });
    }
    await knex.batchInsert('leave_requests', leaveBatch, 500);

    // 10. Outing Requests (25 per org)
    const outingDestinations = ['City Mall', 'Central Library', 'Railway Station', 'Medical Clinic', 'Market'];
    const outingReasons = ['Shopping for study materials', 'Book borrowing', 'Family visit', 'Consultation', 'Groceries'];
    const outingStatuses = ['pending', 'approved', 'out', 'returned'];
    const outingBatch = [];

    const hoursFromNow = (h) => new Date(Date.now() + h * 3600 * 1000).toISOString().slice(0, 19).replace('T', ' ');

    for (let o = 0; o < 25; o += 1) {
      const student = allocatedList[(o * 19) % allocatedList.length];
      const status = outingStatuses[o % outingStatuses.length];
      const reviewed = status !== 'pending';

      outingBatch.push({
        organisation_id: organisationId,
        student_id: student.id,
        hostel_id: student.hostelId,
        destination: outingDestinations[o % outingDestinations.length],
        reason: outingReasons[o % outingReasons.length],
        out_at: hoursFromNow(o % 6),
        expected_return_at: hoursFromNow((o % 6) + 3),
        status,
        reviewed_by: reviewed ? wardenIds[student.gender] : null,
        reviewed_at: reviewed ? timestamp(-1) : null,
        checked_out_at: status === 'out' || status === 'returned' ? hoursFromNow(o % 6) : null,
        returned_at: status === 'returned' ? hoursFromNow((o % 6) + 2.5) : null,
      });
    }
    await knex.batchInsert('outing_requests', outingBatch, 500);

    // 11. Daily Attendance for last 3 days for all allocated students (2,000 * 3 = 6,000 rows per org)
    const attendanceStatuses = ['present', 'present', 'present', 'present', 'absent', 'on_leave'];
    const attendanceBatch = [];

    for (let day = 1; day <= 3; day += 1) {
      for (const [idx, student] of allocatedList.entries()) {
        attendanceBatch.push({
          organisation_id: organisationId,
          student_id: student.id,
          hostel_id: student.hostelId,
          date: isoDate(-day),
          status: attendanceStatuses[(idx + day * 3) % attendanceStatuses.length],
          marked_by: wardenIds[student.gender],
        });
      }
    }
    await knex.batchInsert('attendance', attendanceBatch, 1000);

    // 12. Notices (8 per org)
    const noticeSeeds = [
      ['general', 'all', null, [], 'all', 'Welcome to the New Academic Session', 'Hostel guidelines, curfew hours, and mess timings are active. Check handbook at admin office.', true],
      ['maintenance', 'all', null, [], 'male', 'Boys Hostel Water System Maintenance', 'Scheduled maintenance on Saturday 10 AM to 1 PM. Water pressure will normalize by evening.', false],
      ['event', 'all', null, [], 'female', 'Girls Hostel Annual Cultural Fest', 'Celebrations on Friday evening in the central open amphitheatre. All residents welcome.', false],
      ['general', 'hostel', femaleHostels[0].id, [], 'all', 'Monthly Cleanliness and Room Inspection', 'Wardens will conduct standard floor inspections this Wednesday.', true],
      ['academic', 'year', null, [1], 'all', 'First-Year Hostel Orientation', 'Mandatory orientation meeting at the auditorium on Monday at 5:00 PM.', false],
      ['mess', 'all', null, [], 'all', 'Mess Advisory Committee Feedback Session', 'Open forum with wardens and catering staff this Thursday at 6:30 PM.', false],
      ['maintenance', 'floor', maleHostels[0].id, [1], 'all', 'Floor 1 Electrical Routine Check', 'Electrician team will inspect corridor lighting and panels between 2 PM and 4 PM.', false],
      ['general', 'all', null, [], 'all', 'Inter-Hostel Sports Tournament Registrations', 'Register your badminton, volleyball, and table tennis teams at the hostel reception.', false],
    ];

    for (const [category, targetType, hId, values, audience, title, body, pinned] of noticeSeeds) {
      const [noticeId] = await knex('notices').insert({
        organisation_id: organisationId,
        category,
        target_type: targetType,
        hostel_id: hId,
        audience_gender: audience,
        title: `${title} (${org.code})`,
        body,
        is_pinned: pinned,
        published_by: adminId,
        starts_at: null,
        expires_at: timestamp(30),
      });

      if (values.length) {
        await knex('notice_target_values').insert(
          values.map((val) => ({ organisation_id: organisationId, notice_id: noticeId, value: val })),
        );
      }
    }

    // 13. Mess Menus: 90 days of rotating menus for all 6 hostels
    const WEEK_MENU = [
      ['Idli, Sambar, Coconut Chutney', 'Rice, Sambar, Poriyal, Curd', 'Tea, Biscuits', 'Chapati, Paneer Butter Masala'],
      ['Poha, Banana', 'Veg Pulao, Raita, Papad', 'Coffee, Samosa', 'Rice, Dal Tadka, Aloo Fry'],
      ['Dosa, Tomato Chutney', 'Rice, Rasam, Beans Poriyal', 'Tea, Bajji', 'Chapati, Chana Masala'],
      ['Upma, Kesari Bath', 'Lemon Rice, Curd Rice, Pickle', 'Milk, Cookies', 'Veg Biryani, Onion Raita'],
      ['Puri, Potato Masala', 'Rice, Sambar, Cabbage Poriyal', 'Tea, Medu Vada', 'Chapati, Mixed Veg Curry'],
      ['Ven Pongal, Vada', 'Rice, Kadhi, Bhindi Fry', 'Coffee, Sundal', 'Fried Rice, Gobi Manchurian'],
      ['Aloo Paratha, Curd', 'South Indian Feast, Payasam', 'Juice, Cake Slice', 'Chapati, Dal Makhani'],
    ];

    const todayDate = new Date();
    const menuStart = new Date(Date.UTC(todayDate.getUTCFullYear(), todayDate.getUTCMonth() - 1, 1));
    const menuEnd = new Date(Date.UTC(todayDate.getUTCFullYear(), todayDate.getUTCMonth() + 2, 0));
    const menuBatch = [];

    for (const gender of ['male', 'female']) {
      for (let d = new Date(menuStart); d <= menuEnd; d.setUTCDate(d.getUTCDate() + 1)) {
        const [breakfast, lunch, snacks, dinner] = WEEK_MENU[d.getUTCDay()];
        menuBatch.push({
          organisation_id: organisationId,
          gender,
          date: d.toISOString().slice(0, 10),
          breakfast,
          lunch,
          snacks,
          dinner,
          notes: d.getUTCDay() === 0 ? 'Sunday Special Meal' : null,
          updated_by: wardenIds[gender],
        });
      }
    }
    await knex.batchInsert('mess_menus', menuBatch, 500);

    // 14. Hostel Applications from First-Year Unallocated Students (30 per org)
    const unallocatedFirstYears = allStudents.filter(
      (st) => st.index > ALLOCATED_PER_GENDER && st.index % 4 === 1,
    );
    const appBatch = [];
    for (const [idx, st] of unallocatedFirstYears.slice(0, 30).entries()) {
      const preferred = st.gender === 'male' ? maleHostels[idx % maleHostels.length] : femaleHostels[idx % femaleHostels.length];
      appBatch.push({
        organisation_id: organisationId,
        student_id: st.id,
        preferred_hostel_id: preferred.id,
        preferred_room_type: idx % 2 === 0 ? 'double' : 'quad',
        student_note: 'Requesting room allocation for current semester.',
        status: idx < 15 ? 'pending' : idx < 25 ? 'approved' : 'rejected',
      });
    }
    await knex.batchInsert('hostel_applications', appBatch, 500);

    // 15. Audit Log Entry
    await knex('audit_logs').insert({
      organisation_id: organisationId,
      user_id: adminId,
      action: 'seed',
      entity: 'organisations',
      entity_id: organisationId,
      meta: JSON.stringify({ note: `Demo data initialized: 3,000 students, 6 hostels, 720 rooms` }),
    });
  }
};
