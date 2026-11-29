-- ============================================================
-- 2027 Church Calendar → published activities on the website
-- Paste into Supabase → SQL Editor → Run.
-- Safe to re-run: an event with the same title and start date is skipped.
-- Times are defaults (09:00, Evening = 17:00, Wakati Iselogo = 2–5pm);
-- adjust any of them later in Admin → Activities.
-- ============================================================

do $$
declare
  r record;
  aid uuid;
  t_from time;
  t_to   time;
begin
  for r in
    select * from (values
      -- title,                                                   start,        end,          venue,                 time,       category
      ('New Year Celebration',                                   '2027-01-01', null,         null,                  null,       'Special Service'),
      ('New Year Thanksgiving',                                  '2027-01-02', null,         null,                  null,       'Annual Thanksgiving'),
      ('Beginning the New Year Prayer & Fasting',                '2027-01-04', '2027-01-07', null,                  null,       'Prayer Meeting'),
      ('7-Hour of Glorification (IPL)',                          '2027-01-08', null,         null,                  null,       'Special Service'),
      ('Redeemers Association Meeting',                          '2027-01-09', null,         null,                  null,       'Departmental Meeting'),
      ('NBC General Workers Conference',                         '2027-01-20', '2027-01-21', 'Beulah',              null,       'Convention and Conference'),
      ('WMU Focus Week',                                         '2027-01-24', null,         null,                  null,       'Special Service'),
      ('Month End Prayer and Fasting',                           '2027-01-27', null,         null,                  null,       'Prayer Meeting'),
      ('OBC General Workers Retreat',                            '2027-01-29', '2027-01-30', 'Beulah',              null,       'Workers Meeting'),

      ('Beginning the Month with the Lord Prayer',               '2027-02-01', null,         null,                  null,       'Prayer Meeting'),
      ('OIBC Workers'' Retreat',                                 '2027-02-13', null,         null,                  null,       'Workers Meeting'),
      ('MMU Emphasis Sunday / Lord''s Prayer',                   '2027-02-14', null,         null,                  'evening',  'Special Service'),
      ('Ruth Society Anniversary / OBC Mission Offering',        '2027-02-21', null,         null,                  null,       'Special Service'),
      ('S/S Annual Bible Study',                                 '2027-02-23', '2027-03-03', null,                  null,       'Bible Study'),

      ('Beginning the Month with the Lord Prayer',               '2027-03-01', null,         null,                  null,       'Prayer Meeting'),
      ('OIBC Ushers'' Retreat',                                  '2027-03-06', null,         null,                  null,       'Workers Meeting'),
      ('OBC Wakati Iselogo',                                     '2027-03-12', null,         'Beulah',              'iselogo',  'Prayer Meeting'),
      ('Home Mission Emphasis Sunday',                           '2027-03-14', null,         null,                  null,       'Evangelism and Outreach'),
      ('Church in Conference',                                   '2027-03-21', null,         null,                  null,       'Special Service'),
      ('Good Friday',                                            '2027-03-26', null,         null,                  null,       'Easter Celebration'),
      ('Easter Sunday',                                          '2027-03-28', null,         null,                  null,       'Easter Celebration'),
      ('Easter Monday (Galilee)',                                '2027-03-29', null,         'Beulah',              null,       'Easter Celebration'),

      ('Beginning the Month with the Lord Prayer',               '2027-04-01', null,         null,                  null,       'Prayer Meeting'),
      ('Sunbeam Week / Revival',                                 '2027-04-11', '2027-04-14', null,                  null,       'Children''s Program'),
      ('NBC Annual Convention',                                  '2027-04-16', '2027-04-23', 'BICC, Lagos',         null,       'Convention and Conference'),
      ('Convention Sunday',                                      '2027-04-18', null,         null,                  null,       'Convention and Conference'),
      ('White Sunday',                                           '2027-04-25', null,         null,                  null,       'Special Service'),
      ('Month End Prayer & Fasting',                             '2027-04-28', null,         null,                  null,       'Prayer Meeting'),

      ('Beginning the Month with the Lord Prayer',               '2027-05-01', null,         null,                  null,       'Prayer Meeting'),
      ('MMU A-Day Prayer',                                       '2027-05-02', null,         null,                  null,       'Prayer Meeting'),
      ('Mother''s Day',                                          '2027-05-09', null,         null,                  null,       'Special Service'),
      ('Christian Home Week',                                    '2027-05-09', '2027-05-12', null,                  null,       'Special Service'),
      ('OBC Pastors'' Annual Retreat',                           '2027-05-17', '2027-05-20', 'Ede',                 null,       'Convention and Conference'),
      ('CED Emphasis Sunday / Lord''s Supper',                   '2027-05-23', null,         null,                  'evening',  'Special Service'),
      ('Month End Prayer & Fasting',                             '2027-05-26', null,         null,                  null,       'Prayer Meeting'),

      ('Beginning the Month with the Lord Prayer',               '2027-06-01', null,         null,                  null,       'Prayer Meeting'),
      ('Youth Week',                                             '2027-06-06', '2027-06-12', null,                  null,       'Youth Fellowship'),
      ('OBC Wakati Iselogo',                                     '2027-06-11', null,         'Beulah',              'iselogo',  'Prayer Meeting'),
      ('Special Family Revival',                                 '2027-06-14', '2027-06-16', null,                  null,       'Special Service'),
      ('Father''s Day',                                          '2027-06-20', null,         null,                  null,       'Special Service'),
      ('Mid-Year Prayer Revival',                                '2027-06-27', '2027-06-30', null,                  null,       'Prayer Meeting'),

      ('Beginning the Month with the Lord Prayer',               '2027-07-01', null,         null,                  null,       'Prayer Meeting'),
      ('Redeemers Association Meeting',                          '2027-07-03', null,         null,                  null,       'Departmental Meeting'),
      ('R.A. Week',                                              '2027-07-04', null,         null,                  null,       'Youth Fellowship'),
      ('OIBC 25th Anniversary (Praise Prayer)',                  '2027-07-07', '2027-07-09', null,                  null,       'Church Anniversary'),
      ('OIBC 25th Anniversary Thanksgiving',                     '2027-07-11', null,         null,                  null,       'Church Anniversary'),
      ('Health Week',                                            '2027-07-18', null,         null,                  null,       'Welfare Activity'),
      ('Lydia Week',                                             '2027-07-25', null,         null,                  null,       'Special Service'),
      ('Month End Prayer & Fasting',                             '2027-07-28', null,         null,                  null,       'Prayer Meeting'),

      ('Beginning the Month with the Lord Prayer',               '2027-08-01', null,         null,                  null,       'Prayer Meeting'),
      ('Special Renewal Service',                                '2027-08-08', null,         null,                  null,       'Special Service'),
      ('Church Pastor''s Retirement Programme',                  '2027-08-10', '2027-08-14', null,                  null,       'Special Service'),
      ('BSF Week',                                               '2027-08-15', null,         null,                  null,       'Special Service'),
      ('MMU National Congress',                                  '2027-08-16', '2027-08-20', null,                  null,       'Convention and Conference'),
      ('OBC Annual Conference-in-Session',                       '2027-08-21', '2027-08-25', null,                  null,       'Convention and Conference'),

      ('Beginning the Month with the Lord Prayer',               '2027-09-01', null,         null,                  null,       'Prayer Meeting'),
      ('OIBCC Drama Week',                                       '2027-09-05', '2027-09-08', null,                  null,       'Special Service'),
      ('Wakati Iselogo',                                         '2027-09-10', null,         'Beulah',              'iselogo',  'Prayer Meeting'),
      ('G.A. Coronation',                                        '2027-09-12', null,         null,                  null,       'Youth Fellowship'),
      ('NBTS Ministers'' Conference',                            '2027-09-13', '2027-09-16', null,                  null,       'Convention and Conference'),
      ('OIBC Songs of Service (Combined Choir)',                 '2027-09-19', null,         null,                  null,       'Special Service'),
      ('Month End Prayer and Fasting',                           '2027-09-22', null,         null,                  null,       'Prayer Meeting'),

      ('Beginning the Month with the Lord Prayer / National Day Service', '2027-10-01', null, null,                 null,       'Prayer Meeting'),
      ('Redeemers Association Meeting',                          '2027-10-02', null,         null,                  null,       'Departmental Meeting'),
      ('Association Sunday',                                     '2027-10-03', null,         null,                  null,       'Special Service'),
      ('Children Harvest Thanksgiving',                          '2027-10-10', null,         null,                  null,       'Annual Thanksgiving'),
      ('OBC Annual Stakeholders'' Meeting',                      '2027-10-18', '2027-10-23', 'Different Zones',     null,       'Convention and Conference'),
      ('Month End Prayer & Fasting',                             '2027-10-27', null,         null,                  null,       'Prayer Meeting'),

      ('Beginning the Month with the Lord Prayer',               '2027-11-01', null,         null,                  null,       'Prayer Meeting'),
      ('Adult Harvest Thanksgiving',                             '2027-11-07', null,         null,                  null,       'Annual Thanksgiving'),
      ('Believers Conference',                                   '2027-11-11', '2027-11-13', 'Beulah',              null,       'Convention and Conference'),
      ('Spiritual Revival Service',                              '2027-11-14', null,         null,                  null,       'Special Service'),
      ('Fasting Enrichment Service',                             '2027-11-21', null,         null,                  null,       'Prayer Meeting'),
      ('Month End Prayer & Fasting',                             '2027-11-24', null,         null,                  null,       'Prayer Meeting'),

      ('Beginning the Month with the Lord Prayer',               '2027-12-01', null,         null,                  null,       'Prayer Meeting'),
      ('OBC Carol',                                              '2027-12-05', null,         'Beulah',              'evening',  'Christmas Celebration'),
      ('OIBC Carol',                                             '2027-12-19', null,         null,                  'evening',  'Christmas Celebration'),
      ('Christmas Eve',                                          '2027-12-24', null,         null,                  null,       'Christmas Celebration'),
      ('Christmas Day Celebration',                              '2027-12-25', null,         null,                  null,       'Christmas Celebration'),
      ('End of the Year Prayer & Fasting',                       '2027-12-27', '2027-12-30', null,                  null,       'Prayer Meeting'),
      ('New Year''s Eve',                                        '2027-12-31', null,         null,                  'evening',  'Special Service')
    ) as v(title, start_d, end_d, venue, slot, category)
  loop
    t_from := case r.slot when 'evening' then '17:00' when 'iselogo' then '14:00' else '09:00' end;
    t_to   := case r.slot when 'iselogo' then '17:00' else '18:00' end;

    -- skip if already added
    continue when exists (
      select 1 from church.activity_occurrences ao
        join church.activities a on a.id = ao.activity_id
       where a.title = r.title
         and (ao.start_at at time zone 'Africa/Lagos')::date = r.start_d::date);

    insert into church.activities (title, category_id, default_venue, status, visibility)
    values (r.title,
            (select id from church.activity_categories where name = r.category),
            r.venue, 'active', 'public')
    returning id into aid;

    insert into church.activity_occurrences
      (activity_id, start_at, end_at, venue, occurrence_status, published_at)
    values (
      aid,
      (r.start_d::date + t_from) at time zone 'Africa/Lagos',
      case when r.end_d is not null or r.slot = 'iselogo'
           then (coalesce(r.end_d, r.start_d)::date + t_to) at time zone 'Africa/Lagos' end,
      r.venue,
      'published',
      now());
  end loop;
end $$;

-- Check: should list 81 events for 2027
select (ao.start_at at time zone 'Africa/Lagos')::date as day, a.title, ao.venue
from church.activity_occurrences ao join church.activities a on a.id = ao.activity_id
where extract(year from ao.start_at at time zone 'Africa/Lagos') = 2027
order by ao.start_at;
