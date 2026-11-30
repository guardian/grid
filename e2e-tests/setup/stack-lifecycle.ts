import { getContainerRuntimeClient } from 'testcontainers';

const STACK_LABEL = 'uk.co.guardian.grid.e2e.stack';
const SERVICE_LABEL = 'uk.co.guardian.grid.e2e.service';

export interface StackContainer {
  id: string;
  service: string;
}

/** Labels that let cleanup find a container, including one Docker created but never started. */
export function stackLabels(stackId: string, service: string): Record<string, string> {
  return { [STACK_LABEL]: stackId, [SERVICE_LABEL]: service };
}

export async function findStackContainers(stackId: string): Promise<StackContainer[]> {
  const { container } = await getContainerRuntimeClient();
  const found = await container.dockerode.listContainers({
    all: true,
    filters: { label: [`${STACK_LABEL}=${stackId}`] },
  });

  return found.map(({ Id, Labels }) => ({ id: Id, service: Labels[SERVICE_LABEL] ?? Id }));
}

export async function removeContainer(id: string): Promise<void> {
  const { container } = await getContainerRuntimeClient();

  try {
    await container.getById(id).remove({ force: true, v: true });
  } catch (error) {
    const alreadyRemoved = error instanceof Error && 'statusCode' in error && error.statusCode === 404;
    if (!alreadyRemoved) throw error;
  }
}
