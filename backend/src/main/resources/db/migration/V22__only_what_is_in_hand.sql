-- Whoever puts a part into a drone must have that part in hand.
--
-- Until now, the database asked only about the drone. A guest who may look at a battery could have written it into an own
-- drone. The battery of the owner would have been "in" a drone that the owner cannot see, and could not have been sold.
ALTER POLICY add ON component_installation
    WITH CHECK (drone_id IN (SELECT my_changeable_drones()) AND component_instance_id IN (SELECT my_own_parts()));
