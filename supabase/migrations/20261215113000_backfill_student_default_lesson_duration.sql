-- Backfill existing student defaults only when historical package/lesson
-- records show exactly one unambiguous duration for that student.
with duration_evidence as (
  select student_profile_id, duration_minutes
  from public.lesson_packages
  union
  select student_profile_id, duration_minutes
  from public.lessons
),
resolved_duration as (
  select student_profile_id, min(duration_minutes) as duration_minutes
  from duration_evidence
  group by student_profile_id
  having count(distinct duration_minutes) = 1
)
update public.student_profiles sp
set default_lesson_duration_minutes = rd.duration_minutes
from resolved_duration rd
where rd.student_profile_id = sp.id
  and sp.default_lesson_duration_minutes is null;
