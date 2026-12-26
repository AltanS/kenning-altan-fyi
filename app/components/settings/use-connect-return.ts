/** Hands the code of the sign-in to the maker, and goes back when the maker has answered. */
import { useEffect } from 'react';
import { useNavigate } from 'react-router';

import { useMaker } from '#app/components/own-course/use-maker';
import { maker } from '#app/lib/own-course/client';
import { connectReturn, returnPath } from '#app/lib/own-course/connect-return';

export function useConnectReturn(): void {
  const navigate = useNavigate();
  const { account, accountProblem } = useMaker();
  const returned = connectReturn.read();

  useEffect(() => connectReturn.send((command) => maker.send(command)), []);

  // Without a code there is nothing to wait for: the reader said no, or loaded the page again.
  const isSettled = returned === null || returned.answer === null || account?.connected === true || accountProblem !== null;
  const back = returnPath(returned);
  useEffect(() => {
    if (isSettled) void navigate(back, { replace: true });
  }, [isSettled, back, navigate]);
}
