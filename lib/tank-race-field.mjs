// Race tuning in metres and seconds. Grid positions and HUD colours belong to the
// seats, so the player always starts in the same place regardless of vehicle.
const seats=[
    {color:'#ffce43',lane:-3.4,grid:-15},
    {color:'#de7457',lane:-3.4,grid:-4},
    {color:'#79cbd4',lane:3.4,grid:-5.5},
    {color:'#acaddc',lane:3.4,grid:-16.5},
];

export const VEHICLES=[
    {type:'chaffee',tag:'M24',zh:'M24 霞飞',en:'M24 Chaffee',
        tipZh:'起步快，反打灵敏。',tipEn:'Quick off the line and quick to catch a slide.',
        handling:{cruise:27,boostTop:38,accel:9.4,brake:21,grip:.98,yaw:1.16,mass:.82}},
    {type:'sherman',tag:'M4',zh:'M4 谢尔曼',en:'M4 Sherman',
        tipZh:'刹车有力，适合晚刹入弯。',tipEn:'Strong brakes suit a late turn-in.',
        handling:{cruise:28.5,boostTop:39,accel:8.4,brake:24,grip:1.03,yaw:1,mass:1}},
    {type:'pershing',tag:'M26',zh:'M26 潘兴',en:'M26 Pershing',
        tipZh:'直道极速最高，重车要提早转向。',tipEn:'Fastest on the straight. Turn in early with the heavier hull.',
        handling:{cruise:30.5,boostTop:42,accel:7.4,brake:19,grip:.96,yaw:.92,mass:1.19}},
    {type:'churchill7',tag:'Mk VII',zh:'丘吉尔 Mk VII',en:'Churchill Mk VII',
        tipZh:'抓地力最强，转向较慢。',tipEn:'The strongest grip, with a slower steering response.',
        handling:{cruise:25.5,boostTop:36.5,accel:7.8,brake:22,grip:1.17,yaw:.87,mass:1.26}},
];

export function raceVehicle(value){
    return VEHICLES.find(v=>v.type===value) || VEHICLES[0];
}

export function createField(value){
    const cars=[...VEHICLES],chosen=cars.indexOf(raceVehicle(value));
    [cars[0],cars[chosen]]=[cars[chosen],cars[0]];
    return cars.map((car,i)=>({...car,...seats[i]}));
}
export const FIELD=createField();
