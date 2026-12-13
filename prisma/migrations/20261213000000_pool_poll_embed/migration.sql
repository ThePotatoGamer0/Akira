-- The numbered reaction poll stores the option order and the goal it advertises.
ALTER TABLE "ServerPool" ADD COLUMN "pollOptions" TEXT;
ALTER TABLE "ServerPool" ADD COLUMN "pollGoal" INTEGER;
