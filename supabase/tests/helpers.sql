-- Assertions shared by the numbered test files. Any failure raises and aborts.
create function pg_temp.expect(ok boolean, label text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAILED: %', label; end if;
  raise notice 'ok: %', label;
end;
$$;

-- Runs a statement that must be refused with the given SQLSTATE.
create function pg_temp.expect_error(statement text, code text, label text) returns void
language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    if sqlstate = code then
      raise notice 'ok: %', label;
      return;
    end if;
    raise exception 'FAILED: % (got % %)', label, sqlstate, sqlerrm;
  end;
  raise exception 'FAILED: % (statement succeeded)', label;
end;
$$;
