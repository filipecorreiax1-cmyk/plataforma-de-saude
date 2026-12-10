function isPharmacyPermissionValid({user,location,linkedToUnit=true,permission,permissions=[],mfaVerified=false,now=new Date()}) {
 if(!user)return false;
 if(user.role==="ADMIN")return mfaVerified===true;
 if(user.role!=="PHARMACIST"||!user.twoFactorOn||!user.twoFactorSecret||mfaVerified!==true)return false;
 if(!location||!location.active||location.habilitationStatus!=="ACTIVE")return false;
 if(location.habilitatedFrom&&new Date(location.habilitatedFrom)>now)return false;
 if(location.habilitatedUntil&&new Date(location.habilitatedUntil)<=now)return false;
 if(location.healthUnitId&&(!location.healthUnit?.active||!linkedToUnit))return false;
 if(!permission||permission.revokedAt)return false;
 if(new Date(permission.validFrom)>now)return false;
 if(permission.validUntil&&new Date(permission.validUntil)<=now)return false;
 return permissions.includes(permission.permission);
}
module.exports={isPharmacyPermissionValid};
