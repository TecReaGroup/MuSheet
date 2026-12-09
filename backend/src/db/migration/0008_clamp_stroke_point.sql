-- Stroke points are now clamped on save (x/y to -1..2 of the page, pressure to 0..1, see contract/api.ts).
-- Pages saved before that may hold far-off points, whose rendering froze every reader; clamp them once here.
update annotation_page page
set strokes = (
  select coalesce(jsonb_agg(
    jsonb_set(stroke, '{points}', (
      select jsonb_agg(jsonb_build_array(
        least(greatest((point->>0)::float8, -1), 2),
        least(greatest((point->>1)::float8, -1), 2),
        least(greatest((point->>2)::float8, 0), 1)
      ) order by point_index)
      from jsonb_array_elements(stroke->'points') with ordinality as points(point, point_index)
    )) order by stroke_index), '[]'::jsonb)
  from jsonb_array_elements(page.strokes) with ordinality as strokes(stroke, stroke_index)
)
where exists (
  select 1
  from jsonb_array_elements(page.strokes) as strokes(stroke),
       jsonb_array_elements(stroke->'points') as points(point)
  where (point->>0)::float8 not between -1 and 2
     or (point->>1)::float8 not between -1 and 2
     or (point->>2)::float8 not between 0 and 1
);
