CREATE TABLE IF NOT EXISTS contests (
  id text PRIMARY KEY,
  title text NOT NULL,
  duration_seconds integer NOT NULL CHECK (duration_seconds > 0),
  timing_mode text NOT NULL DEFAULT 'per_user',
  starts_at timestamptz,
  join_password_hash text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE contests ADD COLUMN IF NOT EXISTS timing_mode text NOT NULL DEFAULT 'per_user';
ALTER TABLE contests ADD COLUMN IF NOT EXISTS starts_at timestamptz;
ALTER TABLE contests ADD COLUMN IF NOT EXISTS join_password_hash text;
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY,
  email text NOT NULL,
  display_name text NOT NULL CHECK (char_length(display_name) BETWEEN 2 AND 24),
  password_hash text NOT NULL,
  is_host boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_host boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower ON users (lower(email));
CREATE TABLE IF NOT EXISTS auth_sessions (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auth_sessions_expiry ON auth_sessions (expires_at);
CREATE TABLE IF NOT EXISTS participants (
  id uuid PRIMARY KEY,
  contest_id text NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
  display_name text NOT NULL CHECK (char_length(display_name) BETWEEN 2 AND 24),
  token_hash text UNIQUE,
  user_id uuid REFERENCES users(id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE participants ADD COLUMN IF NOT EXISTS user_id uuid REFERENCES users(id) ON DELETE CASCADE;
ALTER TABLE participants ALTER COLUMN token_hash DROP NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS participants_unique_name ON participants (contest_id, lower(display_name));
CREATE UNIQUE INDEX IF NOT EXISTS participants_unique_user ON participants (contest_id, user_id) WHERE user_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS contest_questions (
  id text PRIMARY KEY,
  contest_id text NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
  skill text NOT NULL,
  prompt text NOT NULL,
  options jsonb NOT NULL,
  answer_index integer NOT NULL CHECK (answer_index BETWEEN 0 AND 3),
  points integer NOT NULL CHECK (points > 0),
  display_order integer NOT NULL,
  UNIQUE (contest_id, display_order)
);
CREATE TABLE IF NOT EXISTS submissions (
  id uuid PRIMARY KEY,
  contest_id text NOT NULL REFERENCES contests(id) ON DELETE CASCADE,
  participant_id uuid NOT NULL UNIQUE REFERENCES participants(id) ON DELETE CASCADE,
  answers integer[] NOT NULL CHECK (cardinality(answers) = 6),
  correct_answers integer[] NOT NULL CHECK (cardinality(correct_answers) = 6),
  score integer NOT NULL CHECK (score >= 0),
  correct_count integer NOT NULL CHECK (correct_count BETWEEN 0 AND 6),
  time_taken_seconds integer NOT NULL CHECK (time_taken_seconds >= 0),
  submitted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS submissions_standings ON submissions (contest_id, score DESC, time_taken_seconds ASC);
INSERT INTO contests (id, title, duration_seconds) VALUES ('weekly-24', 'Weekly Arena #24', 1200) ON CONFLICT (id) DO NOTHING;
INSERT INTO contest_questions (id, contest_id, skill, prompt, options, answer_index, points, display_order) VALUES
('q01','weekly-24','Vocabulary','Choose the word closest in meaning to “resilient”.','["Easily discouraged","Able to recover quickly","Very talkative","Carefully planned"]',1,100,1),
('q02','weekly-24','Grammar','If she ___ earlier, she would have caught the train.','["leaves","would leave","had left","has left"]',2,100,2),
('q03','weekly-24','Reading','The passage suggests that taking a short pause can help us…','["avoid difficult tasks","notice connections we might miss","finish every task faster","remember more details immediately"]',1,150,3),
('q04','weekly-24','Vocabulary','The scientist’s explanation was concise, yet ___ enough to be understood.','["ambiguous","comprehensive","reluctant","temporary"]',1,100,4),
('q05','weekly-24','Grammar','The report, along with its supporting charts, ___ on the desk.','["are","were","have been","is"]',3,100,5),
('q06','weekly-24','Reading','In context, “incubation” most nearly means…','["a period of quiet development","a sudden interruption","a public discussion","a repeated mistake"]',0,150,6)
ON CONFLICT (id) DO NOTHING;
INSERT INTO contests (id,title,duration_seconds,timing_mode) VALUES
  ('grammar-sprint-08','Grammar Sprint #08',900,'per_user'),
  ('reading-rush-07','Reading Rush #07',900,'per_user')
ON CONFLICT (id) DO NOTHING;
INSERT INTO contest_questions (id,contest_id,skill,prompt,options,answer_index,points,display_order)
SELECT 'grammar08-' || display_order,'grammar-sprint-08',skill,prompt,options,answer_index,points,display_order
FROM contest_questions WHERE contest_id='weekly-24'
ON CONFLICT (id) DO NOTHING;
INSERT INTO contest_questions (id,contest_id,skill,prompt,options,answer_index,points,display_order)
SELECT 'reading07-' || display_order,'reading-rush-07',skill,prompt,options,answer_index,points,display_order
FROM contest_questions WHERE contest_id='weekly-24'
ON CONFLICT (id) DO NOTHING;
