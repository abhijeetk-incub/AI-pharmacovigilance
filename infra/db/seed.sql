-- =============================================================================
-- Seed data: dev terminology dictionary + 10 realistic AE cases.
-- Idempotent (ON CONFLICT DO NOTHING). Cases use fixed UUIDs so tests can
-- reference them (see packages/shared/src/seed/cases.ts).
--
-- Designed to GUARANTEE for the Phase 8 e2e suite:
--   * a duplicate pair  : cases c2 & c6 (Metformin / lactic acidosis, same patient)
--   * a safety signal   : cases c8, c9, c10 (Semaglutide / acute pancreatitis x3)
-- =============================================================================

-- ------------------------------------------------ MedDRA (dev sample) --------
INSERT INTO meddra_terms (preferred_term, meddra_code, soc, synonyms) VALUES
  ('Hypotension',            '10021097', 'Vascular disorders', ARRAY['low blood pressure','severe hypotension']),
  ('Lactic acidosis',        '10023676', 'Metabolism and nutrition disorders', ARRAY['lactic acidaemia']),
  ('Myalgia',                '10028411', 'Musculoskeletal and connective tissue disorders', ARRAY['muscle pain','muscle ache']),
  ('Gastrointestinal haemorrhage','10017955','Gastrointestinal disorders', ARRAY['gi bleed','gastrointestinal bleeding','gi hemorrhage']),
  ('Angioedema',             '10002424', 'Immune system disorders', ARRAY['angioneurotic oedema','facial swelling']),
  ('Nausea',                 '10028813', 'Gastrointestinal disorders', ARRAY['feeling sick']),
  ('Vomiting',               '10047700', 'Gastrointestinal disorders', ARRAY['emesis','throwing up']),
  ('Pancreatitis acute',     '10033647', 'Gastrointestinal disorders', ARRAY['acute pancreatitis','pancreatitis']),
  ('Headache',               '10019211', 'Nervous system disorders', ARRAY['cephalalgia']),
  ('Dizziness',              '10013573', 'Nervous system disorders', ARRAY['light-headedness','vertigo']),
  ('Rash',                   '10037844', 'Skin and subcutaneous tissue disorders', ARRAY['skin rash','eruption']),
  ('Diarrhoea',              '10012735', 'Gastrointestinal disorders', ARRAY['diarrhea','loose stools']),
  ('Fatigue',                '10016256', 'General disorders', ARRAY['tiredness','exhaustion']),
  ('Hepatotoxicity',         '10019851', 'Hepatobiliary disorders', ARRAY['liver injury','drug-induced liver injury']),
  ('Renal failure',          '10038435', 'Renal and urinary disorders', ARRAY['kidney failure','acute kidney injury']),
  ('Rhabdomyolysis',         '10039020', 'Musculoskeletal and connective tissue disorders', ARRAY['muscle breakdown']),
  ('Anaphylactic reaction',  '10002198', 'Immune system disorders', ARRAY['anaphylaxis']),
  ('Bradycardia',            '10006093', 'Cardiac disorders', ARRAY['slow heart rate']),
  ('Tachycardia',            '10043071', 'Cardiac disorders', ARRAY['fast heart rate']),
  ('Syncope',                '10042772', 'Nervous system disorders', ARRAY['fainting','blackout']),
  ('Hyperglycaemia',         '10020635', 'Metabolism and nutrition disorders', ARRAY['high blood sugar']),
  ('Hypoglycaemia',          '10020993', 'Metabolism and nutrition disorders', ARRAY['low blood sugar']),
  ('Pruritus',               '10037087', 'Skin and subcutaneous tissue disorders', ARRAY['itching']),
  ('Insomnia',               '10022437', 'Psychiatric disorders', ARRAY['sleeplessness']),
  ('Cough',                  '10011224', 'Respiratory disorders', ARRAY['dry cough'])
ON CONFLICT DO NOTHING;

-- ------------------------------------------------ WHO-DD (dev sample) ---------
INSERT INTO who_dd_drugs (drug_name, who_dd_code, atc_code, synonyms) VALUES
  ('Diltiazem',    'WD-000101', 'C08DB01', ARRAY['cardizem','tiazac']),
  ('Metformin',    'WD-000102', 'A10BA02', ARRAY['glucophage']),
  ('Atorvastatin', 'WD-000103', 'C10AA05', ARRAY['lipitor']),
  ('Warfarin',     'WD-000104', 'B01AA03', ARRAY['coumadin','jantoven']),
  ('Lisinopril',   'WD-000105', 'C09AA03', ARRAY['prinivil','zestril']),
  ('Semaglutide',  'WD-000106', 'A10BJ06', ARRAY['ozempic','wegovy','rybelsus']),
  ('Ibuprofen',    'WD-000107', 'M01AE01', ARRAY['advil','motrin']),
  ('Amoxicillin',  'WD-000108', 'J01CA04', ARRAY['amoxil']),
  ('Simvastatin',  'WD-000109', 'C10AA01', ARRAY['zocor']),
  ('Omeprazole',   'WD-000110', 'A02BC01', ARRAY['prilosec']),
  ('Levothyroxine','WD-000111', 'H03AA01', ARRAY['synthroid']),
  ('Amlodipine',   'WD-000112', 'C08CA01', ARRAY['norvasc']),
  ('Sertraline',   'WD-000113', 'N06AB06', ARRAY['zoloft']),
  ('Insulin glargine','WD-000114','A10AE04', ARRAY['lantus']),
  ('Apixaban',     'WD-000115', 'B01AF02', ARRAY['eliquis'])
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------- cases -------
-- c1 — EMAIL — Diltiazem / severe hypotension — hospitalization (serious)
INSERT INTO ae_cases (id, source_channel, raw_input, structured_payload, status) VALUES
('11111111-1111-4111-8111-111111111111','email',
'From: dr.alvarez@stmarys-clinic.org
Subject: Suspected adverse reaction - diltiazem
Dr. here reporting a 68 year old male patient (initials J.D.) who developed severe
hypotension (BP 78/44) and dizziness approximately 6 hours after starting Cardizem
(diltiazem) 120mg for atrial fibrillation. Patient was admitted overnight for
observation and IV fluids. Onset date 2026-05-02. Reporter: Dr. M. Alvarez,
cardiologist, dr.alvarez@stmarys-clinic.org.',
'{"channel_note":"physician email"}','intake')
ON CONFLICT (id) DO NOTHING;

-- c2 — PORTAL — Metformin / lactic acidosis — life-threatening (serious)  [dup with c6]
INSERT INTO ae_cases (id, source_channel, raw_input, structured_payload, status) VALUES
('22222222-2222-4222-8222-222222222222','portal',
'{"form":"web_intake_v2","patient":{"initials":"M.K.","age":55,"sex":"female"},
"suspect_drug":"Metformin","dose":"1000mg BID","indication":"type 2 diabetes",
"reaction":"lactic acidosis with severe fatigue and rapid breathing","onset":"2026-04-18",
"outcome":"recovering","serious":true,"seriousness":"life-threatening, ICU admission",
"reporter":{"name":"M. Kowalski","type":"consumer","email":"mk.patient@example.com"}}',
'{"channel_note":"consumer portal submission"}','intake')
ON CONFLICT (id) DO NOTHING;

-- c3 — VOICE — Atorvastatin / myalgia — non-serious
INSERT INTO ae_cases (id, source_channel, raw_input, structured_payload, status) VALUES
('33333333-3333-4333-8333-333333333333','voice',
'[Voice transcript - PV hotline] Caller: Hi, um, I''ve been taking atorvastatin,
the 40 milligram, for my cholesterol for about three weeks now and I''ve got this
really achy muscle pain in my thighs and shoulders. It''s not, you know, it''s not
an emergency, I can still get around, but it''s annoying. I''m a 60 year old guy,
initials R.S. Started around the 10th of May. Agent: Thanks, I''ll log that as a
report. Caller: Great, my number is 555-0142 if you need me.',
'{"channel_note":"hotline transcript"}','intake')
ON CONFLICT (id) DO NOTHING;

-- c4 — PDF — Warfarin / GI hemorrhage — hospitalization (serious)
INSERT INTO ae_cases (id, source_channel, raw_input, structured_payload, status) VALUES
('44444444-4444-4444-8444-444444444444','pdf',
'[OCR extract - scanned MedWatch form 3500]
PATIENT: A.B., Female, 72 yrs. SUSPECT PRODUCT: Warfarin (Coumadin) 5mg daily,
indication atrial fibrillation. ADVERSE EVENT: gastrointestinal hemorrhage
(melena, hematemesis), INR 6.8 on admission. Patient hospitalized 4 days,
transfused 2 units. OUTCOME: recovered. EVENT ONSET: 03/28/2026.
REPORTER: J. Chen, PharmD, hospital pharmacist, 555-0188.',
'{"channel_note":"scanned fax OCR","document_ids":[]}','intake')
ON CONFLICT (id) DO NOTHING;

-- c5 — CHAT — Lisinopril / angioedema — hospitalization (serious)
INSERT INTO ae_cases (id, source_channel, raw_input, structured_payload, status) VALUES
('55555555-5555-4555-8555-555555555555','chat',
'[Web chat] user: my lips and tongue swelled up really bad after my blood pressure
pill. bot: I''m sorry to hear that. Which medication? user: lisinopril, 10mg, been on
it 5 days. i went to the ER last night, they said angioedema. bot: Are you okay now?
user: yeah they gave me stuff and kept me a few hours, swelling going down. i''m a
45 yr old man, initials T.N. this was may 14. bot: Thank you, I''ll file an adverse
event report. contact? user: tn45@example.com',
'{"channel_note":"support chat"}','intake')
ON CONFLICT (id) DO NOTHING;

-- c6 — EMAIL — Metformin / lactic acidosis — hospitalization (serious)  [DUPLICATE of c2]
INSERT INTO ae_cases (id, source_channel, raw_input, structured_payload, status) VALUES
('66666666-6666-4666-8666-666666666666','email',
'From: endo.clinic@westside-health.org
Subject: ADR report - metformin lactic acidosis
Reporting on behalf of a 55 year old female patient (initials M.K.) seen in our
clinic. She developed lactic acidosis while on Metformin 1000mg twice daily for
type 2 diabetes; presented with profound fatigue and hyperventilation, admitted to
ICU. Event onset 2026-04-18, now recovering. This may have already been reported by
the patient directly. Reporter: Dr. S. Rahman, endocrinologist.',
'{"channel_note":"physician email; possible duplicate of a consumer report"}','intake')
ON CONFLICT (id) DO NOTHING;

-- c7 — PORTAL — Semaglutide / nausea + vomiting — non-serious
INSERT INTO ae_cases (id, source_channel, raw_input, structured_payload, status) VALUES
('77777777-7777-4777-8777-777777777777','portal',
'{"form":"web_intake_v2","patient":{"initials":"L.P.","age":50,"sex":"female"},
"suspect_drug":"Semaglutide","dose":"0.5mg weekly","indication":"weight management",
"reaction":"persistent nausea and vomiting","onset":"2026-05-05","outcome":"recovering",
"serious":false,"reporter":{"name":"L. Park","type":"consumer","email":"lpark@example.com"}}',
'{"channel_note":"consumer portal submission"}','intake')
ON CONFLICT (id) DO NOTHING;

-- c8 — EMAIL — Semaglutide / acute pancreatitis — hospitalization (serious)  [SIGNAL]
INSERT INTO ae_cases (id, source_channel, raw_input, structured_payload, status) VALUES
('88888888-8888-4888-8888-888888888888','email',
'From: gastro@rivermed.org
Subject: Acute pancreatitis - semaglutide
47 year old male (initials G.H.) admitted with acute pancreatitis (lipase 8x ULN,
epigastric pain radiating to back) after ~8 weeks on semaglutide (Ozempic) 1mg weekly
for type 2 diabetes. No gallstones, minimal alcohol. Hospitalized 5 days. Onset
2026-05-20, recovering. Reporter: Dr. P. Nguyen, gastroenterologist.',
'{"channel_note":"physician email"}','intake')
ON CONFLICT (id) DO NOTHING;

-- c9 — VOICE — Semaglutide / acute pancreatitis — hospitalization (serious)  [SIGNAL]
INSERT INTO ae_cases (id, source_channel, raw_input, structured_payload, status) VALUES
('99999999-9999-4999-8999-999999999999','voice',
'[Voice transcript - PV hotline] Caller: I''m calling about my sister, she''s 52,
initials D.M. She was on Ozempic, semaglutide, for her diabetes and she got really
bad stomach pain and they diagnosed her with pancreatitis, acute pancreatitis. She
was in the hospital for about four days. This started around May 22nd. She''s doing
better now. Agent: I''m sorry to hear that, I''ll record this adverse event report.',
'{"channel_note":"hotline transcript; reported by relative"}','intake')
ON CONFLICT (id) DO NOTHING;

-- c10 — PDF — Semaglutide / acute pancreatitis — life-threatening (serious)  [SIGNAL]
INSERT INTO ae_cases (id, source_channel, raw_input, structured_payload, status) VALUES
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','pdf',
'[OCR extract - scanned hospital ADR form]
PATIENT: E.W., Male, 61 yrs. SUSPECT PRODUCT: Semaglutide (Wegovy) 2.4mg weekly,
indication weight management. EVENT: necrotising acute pancreatitis, transferred to
ICU, organ support required (life-threatening). ONSET: 05/25/2026. OUTCOME: not yet
recovered. REPORTER: Dr. K. Osei, intensivist, 555-0170.',
'{"channel_note":"scanned form OCR"}','intake')
ON CONFLICT (id) DO NOTHING;

-- --------------------------------------------- pre-extracted ICSR fields -----
-- Pre-populated so the dashboard and duplicate/signal steps have deterministic
-- data even before the intake agent runs; intake upserts idempotently.
INSERT INTO ae_case_fields
 (case_id, patient_initials, patient_age, patient_age_unit, patient_sex,
  reporter_name, reporter_type, reporter_email, reporter_phone,
  suspect_drug, drug_indication, drug_dose,
  event_description, event_onset_date, event_outcome, narrative) VALUES
('11111111-1111-4111-8111-111111111111','J.D.',68,'years','male','Dr. M. Alvarez','physician','dr.alvarez@stmarys-clinic.org',NULL,'Diltiazem','atrial fibrillation','120mg','severe hypotension and dizziness','2026-05-02','recovering','68M developed severe hypotension 6h after starting diltiazem; admitted overnight.'),
('22222222-2222-4222-8222-222222222222','M.K.',55,'years','female','M. Kowalski','consumer','mk.patient@example.com',NULL,'Metformin','type 2 diabetes','1000mg BID','lactic acidosis with severe fatigue and rapid breathing','2026-04-18','recovering','55F on metformin developed lactic acidosis; ICU admission.'),
('33333333-3333-4333-8333-333333333333','R.S.',60,'years','male',NULL,'consumer',NULL,'555-0142','Atorvastatin','hypercholesterolaemia','40mg','muscle pain in thighs and shoulders','2026-05-10','not_recovered','60M with myalgia after ~3 weeks on atorvastatin; non-serious.'),
('44444444-4444-4444-8444-444444444444','A.B.',72,'years','female','J. Chen','pharmacist',NULL,'555-0188','Warfarin','atrial fibrillation','5mg daily','gastrointestinal hemorrhage, INR 6.8','2026-03-28','recovered','72F GI hemorrhage on warfarin; hospitalized 4 days, transfused.'),
('55555555-5555-4555-8555-555555555555','T.N.',45,'years','male',NULL,'consumer','tn45@example.com',NULL,'Lisinopril','hypertension','10mg','angioedema (lip and tongue swelling)','2026-05-14','recovering','45M angioedema after 5 days on lisinopril; ER visit.'),
('66666666-6666-4666-8666-666666666666','M.K.',55,'years','female','Dr. S. Rahman','physician',NULL,NULL,'Metformin','type 2 diabetes','1000mg BID','lactic acidosis with fatigue and hyperventilation','2026-04-18','recovering','55F on metformin, lactic acidosis, ICU. Possible duplicate of consumer report.'),
('77777777-7777-4777-8777-777777777777','L.P.',50,'years','female','L. Park','consumer','lpark@example.com',NULL,'Semaglutide','weight management','0.5mg weekly','persistent nausea and vomiting','2026-05-05','recovering','50F nausea/vomiting on semaglutide; non-serious.'),
('88888888-8888-4888-8888-888888888888','G.H.',47,'years','male','Dr. P. Nguyen','physician',NULL,NULL,'Semaglutide','type 2 diabetes','1mg weekly','acute pancreatitis (lipase 8x ULN)','2026-05-20','recovering','47M acute pancreatitis after ~8 weeks on semaglutide; hospitalized 5 days.'),
('99999999-9999-4999-8999-999999999999','D.M.',52,'years','female','D. Martinez (patient''s sister)','consumer',NULL,'555-0163','Semaglutide','type 2 diabetes',NULL,'acute pancreatitis','2026-05-22','recovering','52F acute pancreatitis on semaglutide; hospitalized ~4 days (reported by relative D. Martinez, 555-0163).'),
('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','E.W.',61,'years','male','Dr. K. Osei','physician',NULL,'555-0170','Semaglutide','weight management','2.4mg weekly','necrotising acute pancreatitis, organ support','2026-05-25','not_recovered','61M necrotising acute pancreatitis on semaglutide; ICU, life-threatening.')
ON CONFLICT (case_id) DO NOTHING;
