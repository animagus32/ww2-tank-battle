import {sweepHull as gateContact} from './orchard-hulls.mjs';

export {gateContact};
export const gateRetainedSpeed=.85;

// A* costs are in equivalent road metres. Integrate the speed deficit until
// cruise resumes, including the drivetrain's half-rate pull above 90%.
export function gateRecoveryDistance(drive){
    const cruise=drive.forwardKmh/3.6,loss=1-gateRetainedSpeed;
    return cruise*drive.timeTo90*(loss*loss+.1*.1)/(2*.9);
}
